# Barros Pizza — Vapi voice ordering server

Express API that connects [Vapi](https://vapi.ai) voice calls to the Base44 CRM for Barros Pizza (customer lookup, orders, call logs).

## Quick setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment: copy `.env` and set `BASE44_API_KEY` to your real key (never commit production keys).

3. Start the server:

   ```bash
   npm start
   ```

4. Health check (default port 3000):

   `http://localhost:3000/health`

## Environment variables

| Variable | Description |
|----------|-------------|
| `PORT` | HTTP port (default `3000`) |
| `BASE44_API_KEY` | Bearer token for Base44 (required for CRM calls) |
| `BASE44_APP_ID` | Base44 app id (default `69d35aaa79b03a5cb5a20c3e`) |
| `BASE_URL` | Base44 API base URL (default `https://bistro-sync-flow.base44.app/api`) |

## API routes

| Method | Path | Body | Response |
|--------|------|------|------------|
| `GET` | `/health` | — | `{ status, timestamp, service }` |
| `POST` | `/api/check-customer` | `{ phone }` | `{ exists, customer, phone }` (digits-only phone). May accept Vapi-style `toolCalls` / `message.toolCalls` and return `{ results: [...] }`. |
| `POST` | `/api/submit-order` | `customer_name`, `customer_phone`, `order_items[]`, `order_total`, optional `order_type` (default `pickup`), `status` (default `new`), `special_instructions` | `{ success, order_id, pickup_time }`. Supports batched tool calls like check-customer. |
| `POST` | `/api/log-call` | `phone`, `duration`, optional `call_type` (default `inbound`), `outcome` (default `completed`) | `{ success, call_id }` |

Validation errors return **400** with JSON `{ error, details? }`. Unexpected failures return **500**.

## Vapi assistant

Import `vapi-assistant.barros.json` into Vapi. Replace every `YOUR_SERVER_URL` placeholder with your deployed origin (no trailing slash), e.g. `https://your-app.up.railway.app`.

## Deployment (e.g. Railway)

- Create a new service from this repository (or deploy the folder).
- Set `BASE44_API_KEY` (and optionally `BASE_URL`, `BASE44_APP_ID`, `PORT`) in the platform environment UI.
- Ensure the public URL uses HTTPS; point Vapi tool URLs at that origin.

## Security

- Do not commit a `.env` file that contains a real `BASE44_API_KEY`.
- Treat `BASE44_API_KEY` like a password; rotate it if it is exposed.
