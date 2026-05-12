require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const baseUrl = (process.env.BASE_URL || 'https://bistro-sync-flow.base44.app/api').replace(
  /\/$/,
  '',
);
const appId = process.env.BASE44_APP_ID || '69d35aaa79b03a5cb5a20c3e';
const apiKey = process.env.BASE44_API_KEY;

function base44Headers() {
  return {
    Authorization: `Bearer ${apiKey}`,
    'X-App-Id': appId,
    'Content-Type': 'application/json',
  };
}

function normalizePhone(phone) {
  if (phone == null || phone === '') return '';
  return String(phone).replace(/\D/g, '');
}

function pickId(obj, keys = ['id', 'order_id', '_id', 'documentId']) {
  if (!obj || typeof obj !== 'object') return null;
  for (const k of keys) {
    if (obj[k] != null && obj[k] !== '') return String(obj[k]);
  }
  return null;
}

function unwrap(data) {
  if (data == null) return data;
  if (typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'data')) {
    return unwrap(data.data);
  }
  return data;
}

async function lookupCustomer(normalizedPhone) {
  const url = `${baseUrl}/customers`;
  const { data, status } = await axios.get(url, {
    params: { phone: normalizedPhone },
    headers: base44Headers(),
    validateStatus: () => true,
  });

  if (status === 404) {
    return { exists: false, customer: null };
  }
  if (status >= 400) {
    const err = new Error((data && data.message) || 'Base44 error');
    err.response = { status, data };
    throw err;
  }

  const raw = unwrap(data);
  let customer = null;
  if (Array.isArray(raw)) {
    customer = raw.length ? raw[0] : null;
  } else if (raw && typeof raw === 'object') {
    if (Array.isArray(raw.customers)) customer = raw.customers[0] || null;
    else if (raw.customer) customer = raw.customer;
    else if (raw.id || raw._id || raw.phone) customer = raw;
  }
  return { exists: Boolean(customer), customer };
}

async function checkCustomerHandler(body) {
  const phone = body.phone;
  if (phone == null || String(phone).trim() === '') {
    const e = new Error('phone is required');
    e.statusCode = 400;
    throw e;
  }
  const normalized = normalizePhone(phone);
  if (!normalized) {
    const e = new Error('phone must contain digits');
    e.statusCode = 400;
    throw e;
  }
  if (!apiKey || apiKey === 'YOUR_API_KEY_HERE') {
    const e = new Error('BASE44_API_KEY is not configured');
    e.statusCode = 500;
    throw e;
  }
  const { exists, customer } = await lookupCustomer(normalized);
  return { exists, customer, phone: normalized };
}

async function submitOrderHandler(body) {
  const {
    customer_name,
    customer_phone,
    order_items,
    order_total,
    order_type = 'pickup',
    status = 'new',
    special_instructions,
  } = body;

  if (!customer_name || String(customer_name).trim() === '') {
    const e = new Error('customer_name is required');
    e.statusCode = 400;
    throw e;
  }
  if (customer_phone == null || String(customer_phone).trim() === '') {
    const e = new Error('customer_phone is required');
    e.statusCode = 400;
    throw e;
  }
  if (!Array.isArray(order_items) || order_items.length === 0) {
    const e = new Error('order_items must be a non-empty array');
    e.statusCode = 400;
    throw e;
  }
  if (order_total == null || Number.isNaN(Number(order_total))) {
    const e = new Error('order_total is required and must be a number');
    e.statusCode = 400;
    throw e;
  }

  const payload = {
    customer_name: String(customer_name).trim(),
    customer_phone: normalizePhone(customer_phone),
    order_items,
    order_total: Number(order_total),
    order_type,
    status,
    source: 'vapi',
    created_at: new Date().toISOString(),
  };
  if (special_instructions != null && String(special_instructions).trim() !== '') {
    payload.special_instructions = String(special_instructions).trim();
  }

  if (!apiKey || apiKey === 'YOUR_API_KEY_HERE') {
    const e = new Error('BASE44_API_KEY is not configured');
    e.statusCode = 500;
    throw e;
  }

  const { data, status: httpStatus } = await axios.post(`${baseUrl}/orders`, payload, {
    headers: base44Headers(),
    validateStatus: () => true,
  });

  if (httpStatus >= 400) {
    const err = new Error((data && data.message) || 'Base44 order submission failed');
    err.response = { status: httpStatus, data };
    throw err;
  }

  const order = unwrap(data);
  const order_id = pickId(order, ['id', 'order_id', '_id', 'documentId']) || '';
  return {
    success: true,
    order_id,
    pickup_time: '20-25 minutes',
  };
}

async function logCallHandler(body) {
  const {
    phone,
    duration,
    call_type = 'inbound',
    outcome = 'completed',
  } = body;

  if (phone == null || String(phone).trim() === '') {
    const e = new Error('phone is required');
    e.statusCode = 400;
    throw e;
  }
  if (duration == null || Number.isNaN(Number(duration))) {
    const e = new Error('duration is required and must be a number');
    e.statusCode = 400;
    throw e;
  }

  const payload = {
    phone: normalizePhone(phone),
    duration: Number(duration),
    call_type,
    outcome,
    source: 'vapi',
    timestamp: new Date().toISOString(),
  };

  if (!apiKey || apiKey === 'YOUR_API_KEY_HERE') {
    const e = new Error('BASE44_API_KEY is not configured');
    e.statusCode = 500;
    throw e;
  }

  const { data, status: httpStatus } = await axios.post(`${baseUrl}/calls`, payload, {
    headers: base44Headers(),
    validateStatus: () => true,
  });

  if (httpStatus >= 400) {
    const err = new Error((data && data.message) || 'Base44 call log failed');
    err.response = { status: httpStatus, data };
    throw err;
  }

  const call = unwrap(data);
  const call_id = pickId(call, ['id', 'call_id', '_id', 'documentId']) || '';
  return { success: true, call_id };
}

function extractToolCalls(body) {
  if (!body || typeof body !== 'object') return null;
  const fromMessage = body.message && (body.message.toolCalls || body.message.tool_calls);
  const direct =
    body.toolCalls ||
    body.tool_calls ||
    body.toolCallList ||
    fromMessage;
  return Array.isArray(direct) ? direct : null;
}

function parseToolArgs(toolCall) {
  const fn = toolCall.function || toolCall;
  let raw = fn.arguments;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw || '{}');
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' ? raw : {};
}

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'Barros Pizza Vapi Server',
  });
});

app.post('/api/check-customer', async (req, res) => {
  try {
    const toolCalls = extractToolCalls(req.body);
    if (toolCalls && toolCalls.length) {
      const results = [];
      for (const tc of toolCalls) {
        const name = (tc.function && tc.function.name) || tc.name || '';
        const id = tc.id || tc.toolCallId || null;
        try {
          if (name === 'check_customer') {
            const args = parseToolArgs(tc);
            const result = await checkCustomerHandler({ phone: args.phone });
            results.push({ toolCallId: id, name, result });
          } else {
            results.push({
              toolCallId: id,
              name,
              result: { error: `Unsupported tool: ${name}` },
            });
          }
        } catch (e) {
          results.push({
            toolCallId: id,
            name,
            result: { error: e.message || 'Error', status: e.statusCode || 500 },
          });
        }
      }
      const hasError = results.some((r) => r.result && r.result.error);
      return res.status(hasError ? 400 : 200).json({ results });
    }

    const out = await checkCustomerHandler(req.body);
    res.json(out);
  } catch (err) {
    console.error('[check-customer]', err.response?.data || err.message);
    const isVal = err.statusCode === 400;
    const code = isVal ? 400 : 500;
    res.status(code).json({
      error: err.message || 'Unexpected error',
      details: err.response?.data,
    });
  }
});

app.post('/api/submit-order', async (req, res) => {
  try {
    const toolCalls = extractToolCalls(req.body);
    if (toolCalls && toolCalls.length) {
      const results = [];
      for (const tc of toolCalls) {
        const name = (tc.function && tc.function.name) || tc.name || '';
        const id = tc.id || tc.toolCallId || null;
        try {
          if (name === 'submit_order') {
            const args = parseToolArgs(tc);
            const result = await submitOrderHandler(args);
            results.push({ toolCallId: id, name, result });
          } else {
            results.push({
              toolCallId: id,
              name,
              result: { error: `Unsupported tool: ${name}` },
            });
          }
        } catch (e) {
          results.push({
            toolCallId: id,
            name,
            result: { error: e.message || 'Error', status: e.statusCode || 500 },
          });
        }
      }
      const hasError = results.some((r) => r.result && r.result.error);
      return res.status(hasError ? 400 : 200).json({ results });
    }

    const out = await submitOrderHandler(req.body);
    res.json(out);
  } catch (err) {
    console.error('[submit-order]', err.response?.data || err.message);
    const isVal = err.statusCode === 400;
    const code = isVal ? 400 : 500;
    res.status(code).json({
      error: err.message || 'Unexpected error',
      details: err.response?.data,
    });
  }
});

app.post('/api/log-call', async (req, res) => {
  try {
    const out = await logCallHandler(req.body);
    res.json(out);
  } catch (err) {
    console.error('[log-call]', err.response?.data || err.message);
    const isVal = err.statusCode === 400;
    const code = isVal ? 400 : 500;
    res.status(code).json({
      error: err.message || 'Unexpected error',
      details: err.response?.data,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Barros Pizza Vapi server listening on port ${PORT}`);
});
