The official technical documentation for Alif Internet Acquiring (WebCheckout) is hosted at [**Alif Acquiring Docs**](https://docs.acquiring.alif.tj/intro). \[[1](https://github.com/TexhubPro/alif-pay/blob/main/docs/dev/README.md), [2](https://docs.acquiring.alif.tj/intro/)\]

Core Integration Details

* **Documentation Sections.** The portal is organized into four main sections: intro, payments, tokenization, and marketplace. \[[1](https://github.com/TexhubPro/alif-pay/blob/main/docs/dev/README.md)\]  
* **API Environments.**  
  * **Test / Sandbox:** https\://test-web.alif.tj (includes test cards for simulating failed or successful transactions).  
  * **Production:** https\://web.alif.tj. \[[1](https://docs.acquiring.alif.tj/intro/)\]  
*   
* **Payment Initialization.** Payments are initiated via POST /v2/ using your terminal key, an HMAC signature token, order\_id, amount, callback\_url, and return\_url. A successful call returns a checkout url to redirect the customer. \[[1](https://docs.acquiring.alif.tj/intro/)\]  
* **Supported Methods.** Accepts Korti Milli, Visa, Mastercard, Apple Pay, Google Pay, QR payments, and Salom installments. \[[1](https://alif.tj/en/business/acquiring), [2](https://alif.tj/en/business/merchant-acquiring)\]  
* **Webhooks.** Alif sends automated POST status updates to your callback\_url upon transaction state changes, which must return HTTP 200. \[[1](https://docs.acquiring.alif.tj/intro/)\]  
* **Legacy & Community References.** An older specification is available on [Alif Capital WebCheckout](https://alifcapital.github.io/webcheckout), and a PHP/Laravel SDK implementation with detailed notes on HMAC signing and marketplace split-payments can be found in the [TexhubPro alif-pay GitHub repository](https://github.com/TexhubPro/alif-pay/blob/main/docs/dev/README.md). \[[1](https://alifcapital.github.io/webcheckout), [2](https://github.com/TexhubPro/alif-pay/blob/main/docs/dev/README.md)\]

If you're integrating a specific flow, let me know if you need help with:

**HMAC token generation** and request signing**Marketplace split payments** and delivery confirmation endpoints**Card tokenization** or recurring subscriptions**Webhook payload verification**

Every outgoing Alif Acquiring API request is signed with a 64-character lowercase hex HMAC-SHA256 digest, using a **two-step signing scheme** where your terminal password is first hashed with your terminal ID.

1\. Two-Step HMAC Signing Process

1. **Derive the Signing Key:** Hash your raw terminal\_password using terminal\_id (also called key) as the HMAC secret.  
   text

```
hashed_password = HMAC_SHA256(key = terminal_id, message = terminal_password)
```

2.   
   Use code with caution.  
3. **Sign the Concatenated Payload:** Concatenate the required request fields in strict order without delimiters and sign with hashed\_password.  
   text

```
signature = HMAC_SHA256(key = hashed_password, message = dataToSign)
```

4.   
   Use code with caution.

---

2\. Endpoint Signing Formulas & Placement

Depending on the endpoint, the 64-character signature goes either in the JSON body (token or hash) or in an HTTP header (hash or Token):

| Endpoint | Where Signature Goes | dataToSign Concatenation Order |
| ----- | ----- | ----- |
| **POST /v2/** (Standard & Marketplace payment) | Body: token | key \+ order\_id \+ amount \+ callback\_url |
| **POST /v2/** (Tokenization init) | Body: data.token | key \+ phone \+ gate |
| **POST /checktxn** | Body: token | key \+ orderId |
| **POST /cancel/standard** | Body: token | key \+ transaction\_id \+ amount |
| **POST /cancel/marketplace** | Body: token | key \+ transaction\_id \+ amount |
| **POST /confirm-delivery** | Body: token | key \+ transaction\_id \+ amount |
| **POST /confirm-vsa-and-mcr-delivery** | Body: token | key \+ parent\_transaction\_id |
| **POST /currency** | Body: token | key \+ order\_id |
| **GET /conditions/{key}** | Header: Token | key |
| **POST /pay/token** | Header: hash | key \+ order\_id \+ amount \+ token *(UUID)* |
| **POST /tokenization/status** | Header: hash | key \+ request\_id |
| **POST /tokenization/remove** | Header: hash | key \+ token *(UUID)* |
| **POST /subscription/create** | Body: hash | terminal\_id \+ order\_id \+ amount \+ token\_request\_id |
| **POST /subscription/status** | Body: hash | terminal\_id \+ order\_id |
| **POST /subscription/cancel** | Body: hash | terminal\_id \+ order\_id |

2\. Endpoint Signing Formulas & Placement

---

3\. Node.js Signing Helper Example

javascript

```
const crypto = require('crypto');

class AlifSigner {
  constructor(terminalId, terminalPassword) {
    this.terminalId = String(terminalId);
    // Pre-compute the signing key once
    this.hashedPassword = crypto
      .createHmac('sha256', this.terminalId)
      .update(String(terminalPassword))
      .digest('hex');
  }

  // Always format amounts to exactly 2 decimal places (e.g., 150 -> "150.00")
  static formatAmount(amount) {
    return Number(amount).toFixed(2);
  }

  sign(...parts) {
    const dataToSign = parts.map(String).join('');
    return crypto
      .createHmac('sha256', this.hashedPassword)
      .update(dataToSign)
      .digest('hex');
  }
}

// Usage examples:
const signer = new AlifSigner('123456', 'super-secret');

// 1. Standard or Marketplace POST /v2/
const amountStr = AlifSigner.formatAmount(500.5); // "500.50"
const initToken = signer.sign('123456', 'MP_ORDER_123', amountStr, 'https://merchant.com/callback');

// 2. Marketplace POST /confirm-delivery
const confirmToken = signer.sign('123456', '789013', AlifSigner.formatAmount(300));
```

Use code with caution.  
---

Critical Pitfalls to Avoid

* **Amount Decimal Formatting.** Every endpoint that includes amount in dataToSign requires **strictly 2 decimal places** (e.g., "100.00", not "100" or "100.5"). Passing an unformatted float causes 401 Unauthorized (Неверный токен).  
* **token vs hash on Tokenized Payments.** In POST /pay/token, the token field in the JSON body is the **card/wallet UUID** from tokenization, while the **HMAC signature** goes into the HTTP header named hash.  
* **Optional info\_hash for Tax Receipts.** On POST /v2/ with gate: korti\_milli, if you pass fiscal/tax data inside the info string, you must also include info\_hash \= HMAC\_SHA256(hashed\_password, info) in the request body.  
* **Matching gate Header and Body.** For POST /v2/ standard and tokenization requests, send gate in **both** the HTTP header and the JSON body with identical values. For marketplace payments, send the HTTP header isMarketPlace: true instead.

If you'd like, let me know:

* Which **specific endpoints** you're implementing first (e.g., POST /v2/ marketplace checkout, /confirm-delivery, /pay/token)  
* Your **preferred language** (Node.js/TypeScript, PHP, Python, Go)

I can share a complete, typed API client wrapper for those endpoints.

[Alif Marketplace](https://aliftechs.com/alif-market-place/) splits a single customer payment across multiple sellers using a parent-child transaction model and holds funds until you explicitly confirm delivery per child transaction.

1\. Marketplace Lifecycle Overview

1. **Initialize Payment (POST /v2/ with isMarketPlace: true):** You pass the total amount, marketplace fee, and an items array of sellers. Alif creates one **parent transaction** (for the customer charge) and one **child transaction** per seller item.  
2. **Payment Webhook (event: "payment"):** When the customer pays, Alif sends a webhook containing the parent transactionId and an items array mapping each seller's sub\_order\_id to its child transaction\_id (status: "awaiting\_delivery").  
3. **Confirm Delivery:** Once an item is delivered, you call /confirm-delivery (or /confirm-vsa-and-mcr-delivery for Visa/Mastercard) to release funds to the seller.  
4. **Optional Cancellation (POST /cancel/marketplace):** Cancels/refunds an unconfirmed or confirmed child transaction.

---

2\. Initialize Marketplace Split Payment (POST /v2/)

Send the HTTP header **isMarketPlace: true** (do **not** send a gate header).

* **Signature Formula:** HMAC\_SHA256(hashed\_password, key \+ order\_id \+ amount \+ callback\_url)  
* **Amount Rules:** amount (total order) must equal fee (marketplace commission) \+ the sum of price \* count across all items. Every monetary value must be formatted to **2 decimal places** ("150.00").

json

```
{
  "key": "123456",
  "token": "64-char-hmac-signature",
  "order_id": "MP_ORD_9001",
  "amount": "550.00",
  "fee": "50.00",
  "callback_url": "https://example.com",
  "return_url": "https://example.com",
  "phone": "992900000000",
  "info": "Construction materials order #9001",
  "items": [
    {
      "sub_order_id": "SUB_01",
      "shop_name": "Cement Supply LLC",
      "inn": "010012345",
      "account": "20202972000000000001",
      "bik": "350101800",
      "price": "300.00",
      "count": 1,
      "title": "Portland Cement M500 (10 bags)",
      "vat": "0.00",
      "is_installment": true,
      "installment_condition": 6
    },
    {
      "sub_order_id": "SUB_02",
      "shop_name": "Steel & Rebar Co",
      "inn": "010098765",
      "account": "20202972000000000002",
      "bik": "350101800",
      "price": "100.00",
      "count": 2,
      "title": "Rebar 12mm",
      "vat": "0.00",
      "is_installment": false
    }
  ]
}
```

Use code with caution.

*Note: Store the transaction\_id returned for each sub\_order\_id in the payment webhook—you need those child IDs for delivery confirmation and cancellations.*

---

3\. Delivery Confirmation Endpoints

Alif splits delivery confirmation into **two separate endpoints** depending on which payment method the customer chose at checkout (returned in the payment webhook's gate / payment method field):

| Endpoint | When to Use | HMAC Formula (token in body) | Required Body Fields |
| ----- | ----- | ----- | ----- |
| **POST /confirm-delivery** | Korti Milli, Alif Wallet/QR, Salom Installments | key \+ transaction\_id \+ amount | key, token, transaction\_id *(child ID)*, amount *(2 decimals)* |
| **POST /confirm-vsa-and-mcr-delivery** | Visa (vsa) and Mastercard (mcr) | key \+ parent\_transaction\_id | key, token, parent\_transaction\_id *(parent ID)* |

3\. Delivery Confirmation Endpoints

**A. Standard / Local Methods (POST /confirm-delivery)**

Confirm each seller's child transaction individually (supports partial order fulfillment):

json

```
{
  "key": "123456",
  "token": "HMAC_SHA256(hashed_password, '123456' + '789013' + '300.00')",
  "transaction_id": "789013",
  "amount": "300.00"
}
```

Use code with caution.

**B. Visa & Mastercard (POST /confirm-vsa-and-mcr-delivery)**

Visa and Mastercard captures operate on the **parent** transaction rather than individual child items:

json

```
{
  "key": "123456",
  "token": "HMAC_SHA256(hashed_password, '123456' + '789012')",
  "parent_transaction_id": "789012"
}
```

Use code with caution.

**C. Confirmation Webhook (event: "confirm")**

After calling either confirmation endpoint, Alif sends an asynchronous webhook to your callback\_url:

* **Payload fields:** event: "confirm", terminal\_id, transaction\_id, status ("confirmed"), token.  
* **Verification formula:** HMAC\_SHA256(hashed\_password, terminal\_id \+ transaction\_id \+ status).

---

4\. Marketplace Cancellation (POST /cancel/marketplace)

To cancel or refund a specific seller's item before or after delivery confirmation:

* **Endpoint:** POST /cancel/marketplace  
* **Signature Formula:** HMAC\_SHA256(hashed\_password, key \+ transaction\_id \+ amount)  
* **Body:**

json

```
{
  "key": "123456",
  "token": "HMAC_SHA256(hashed_password, '123456' + '789013' + '300.00')",
  "transaction_id": "789013",
  "amount": "300.00"
}
```

Use code with caution.

Key Caveats for Marketplace Integrations

* **Seller Bank Details:** Every item in items requires valid Tajik banking details (inn, 20-digit account, and 9-digit bik) so Alif can settle funds to the vendor upon confirmation.  
* **Salom Installment Conditions:** If is\_installment: true is set on an item, installment\_condition must match an active term (e.g., 3, 6, 12 months) retrieved from GET /conditions/{key}.  
* **Visa/Mastercard Split Caveat:** Because POST /confirm-vsa-and-mcr-delivery confirms the entire parent\_transaction\_id at once, wait until all items in a Visa/Mastercard order are ready for fulfillment before calling it.

If you'd like, let me know:

* Your **backend stack** (e.g., Node.js/TypeScript, PHP, Python)  
* Whether you need to handle **Salom installment conditions (GET /conditions/{key})** or **partial order cancellations**

I can generate a complete service module managing the parent/child transaction states and webhook transitions.

Alif Acquiring provides two distinct mechanisms for repeat billing: Card/Wallet Tokenization (for merchant-initiated one-click or variable charges using a saved payment token) and Managed Subscriptions (where Alif automatically schedules and executes fixed recurring charges).

---

1\. Card & Wallet Tokenization (On-Demand Charges)

Use this flow when you control the billing schedule or charge variable amounts (e.g., saved card checkout).

**Step A: Bind a Card or Wallet (POST /v2/)**

Send the gate value (e.g., korti\_milli, vsa, mcr, alif\_mobi) in **both** the HTTP header and the JSON body, along with "isTokenize": true.

* **Signature (data.token):** HMAC\_SHA256(hashed\_password, key \+ phone \+ gate)  
* **Request Body:**

json

```
{
  "key": "123456",
  "gate": "korti_milli",
  "isTokenize": true,
  "data": {
    "token": "64-char-hmac-signature",
    "order_id": "BIND_1001",
    "phone": "992900000000",
    "callback_url": "https://example.com",
    "return_url": "https://example.com"
  }
}

```

Use code with caution.

Redirect the user to the returned url to complete binding. Alif sends a tokenize webhook (Payload.token \= saved card UUID, Payload.orderId \= request\_id) to your callback\_url.

**Step B: Verify Token Status (POST /tokenization/status)**

Because the tokenize webhook has no HMAC signature, verify the binding state via API:

* **HTTP Header hash:** HMAC\_SHA256(hashed\_password, key \+ request\_id)  
* **Body:** { "key": "123456", "request\_id": "BIND\_1001" }

**Step C: Charge the Saved Token (POST /pay/token)**

* **HTTP Header hash:** HMAC\_SHA256(hashed\_password, key \+ order\_id \+ amount \+ token)  
* **Body:**

json

```
{
  "key": "123456",
  "order_id": "ORD_5002",
  "amount": "120.00",
  "token": "saved-card-uuid-from-tokenization",
  "info": "One-click checkout",
  "callback_url": "https://example.com"
}

```

Use code with caution.

*(To unlink a saved card later, call POST /tokenization/remove with header hash \= HMAC\_SHA256(hashed\_password, key \+ token) and body { "key": "123456", "token": "saved-card-uuid" }.)*

---

2\. Managed Recurring Subscriptions

Use this flow when you want Alif's billing engine to automatically execute fixed-amount charges on a set interval after a user completes tokenization.

| Endpoint | Purpose | HMAC Formula (hash in body) | Required Body Fields |
| ----- | ----- | ----- | ----- |
| **POST /subscription/create** | Start an automated recurring schedule | terminal\_id \+ order\_id \+ amount \+ token\_request\_id | terminal\_id, order\_id, amount, token\_request\_id, period *(days)*, callback\_url, hash |
| **POST /subscription/status** | Check active/paused/cancelled state | terminal\_id \+ order\_id | terminal\_id, order\_id, hash |
| **POST /subscription/cancel** | Stop future recurring charges | terminal\_id \+ order\_id | terminal\_id, order\_id, hash |

2\. Managed Recurring Subscriptions

**Example: Create Subscription (POST /subscription/create)**

json

```
{
  "terminal_id": "123456",
  "order_id": "SUB_PLAN_77",
  "amount": "49.00",
  "token_request_id": "BIND_1001",
  "period": 30,
  "callback_url": "https://example.com",
  "hash": "HMAC_SHA256(hashed_password, '123456' + 'SUB_PLAN_77' + '49.00' + 'BIND_1001')"
}

```

Use code with caution.  
---

Key Caveats

* **Field Naming Shift (key vs. terminal\_id):** Tokenization endpoints (/v2/, /pay/token, /tokenization/status) use "key", while /subscription/\* endpoints use "terminal\_id" for the exact same terminal ID value.  
* **Signature Placement Shift (Header vs. Body):** /pay/token, /tokenization/status, and /tokenization/remove expect the HMAC signature in the HTTP **hash header**, whereas /subscription/\* endpoints expect **hash in the JSON body**.  
* **token\_request\_id vs. token UUID:** POST /subscription/create takes token\_request\_id (the original order\_id from your tokenization init request), whereas POST /pay/token takes the actual bound card token UUID.

If you'd like, let me know:

* Whether you're building **one-click saved card checkouts** or **fixed-interval subscriptions**  
* Your **backend language**

I can write a complete code module handling the tokenization callback, status verification, and repeat charges.

To verify an Alif Acquiring webhook payload, compute an **HMAC-SHA256 hex signature** using your **pre-hashed terminal password** and compare it against the incoming token field in the JSON body.

1\. Derive the Signing Key

Before verifying any webhook, hash your raw terminal\_password with your terminal key (also referred to as terminal\_id):

text

```
hashed_password = HMAC_SHA256(key = terminal_id, message = terminal_password)
```

Use code with caution.

*(In PHP: hash\_hmac('sha256', \$terminalPassword, \$terminalId))*

---

2\. Build the Concatenated String by Event Type

Alif uses different concatenation formulas depending on the event field in the callback JSON:

| Webhook Event (event) | Payload Fields Concatenated | Formula |
| ----- | ----- | ----- |
| **payment** (Standard & Marketplace) | orderId \+ status \+ transactionId | HMAC\_SHA256(hashed\_password, orderId \+ status \+ transactionId) |
| **cancel** (Standard & Marketplace) | terminal\_id \+ transaction\_id \+ status | HMAC\_SHA256(hashed\_password, terminal\_id \+ transaction\_id \+ status) |
| **confirm** (Marketplace delivery) | terminal\_id \+ transaction\_id \+ status | HMAC\_SHA256(hashed\_password, terminal\_id \+ transaction\_id \+ status) |
| **tokenize** (Card/wallet binding) | *No HMAC signature field* | Payload.token is the bound payment UUID, not an HMAC signature. Verify via POST /tokenization/status if needed. |

2\. Build the Concatenated String by Event Type

---

3\. Node.js Implementation Example

Use crypto.timingSafeEqual to prevent timing attacks when comparing the 64-character lowercase hex strings:

javascript

```
const crypto = require('crypto');

function verifyAlifWebhook(payload, terminalId, terminalPassword) {
  // 1. Pre-hash the terminal password using terminalId as the HMAC key
  const hashedPassword = crypto
    .createHmac('sha256', String(terminalId))
    .update(String(terminalPassword))
    .digest('hex');

  // 2. Determine the data string based on the event type
  let dataToSign;
  if (payload.event === 'payment' || !payload.event) {
    // Standard and Marketplace payment callbacks (camelCase fields)
    dataToSign = `${payload.orderId}${payload.status}${payload.transactionId}`;
  } else if (payload.event === 'cancel' || payload.event === 'confirm') {
    // Cancellation and Marketplace delivery confirmation callbacks (snake_case fields)
    dataToSign = `${payload.terminal_id}${payload.transaction_id}${payload.status}`;
  } else {
    return false;
  }

  // 3. Compute expected HMAC-SHA256 signature
  const expectedToken = crypto
    .createHmac('sha256', hashedPassword)
    .update(dataToSign)
    .digest('hex');

  // 4. Constant-time comparison
  if (!payload.token || payload.token.length !== expectedToken.length) {
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(expectedToken, 'utf8'),
    Buffer.from(payload.token, 'utf8')
  );
}
```

Use code with caution.

Key Implementation Caveats

* **Field Casing Differs by Event.** payment webhooks use camelCase (orderId, transactionId), whereas cancel and confirm webhooks use snake\_case (terminal\_id, transaction\_id).  
* **Strict HTTP 200 Response.** Your endpoint must return HTTP 200 within 20 seconds. Otherwise, Alif retries 5 times every \~10 seconds, then once per hour up to 15 attempts total.  
* **Idempotency.** Alif may deliver the same webhook multiple times if a 200 acknowledgment drops. Deduplicate using the (transactionId / transaction\_id, status) pair.  
* **Tokenization Security.** Because tokenize callbacks do not contain an HMAC signature, treat the incoming Payload.orderId as a trigger and confirm the binding state via POST /tokenization/status before trusting it.

If you'd like, share:

* Your **backend language/framework** (e.g., Node.js/Express, PHP/Laravel, Python)  
* Whether you're handling **standard payments, marketplace splits, or subscriptions**

I can provide a complete, drop-in webhook route handler with idempotency checks.

