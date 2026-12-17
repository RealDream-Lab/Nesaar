# Nesaar License Issuer (CLI and local web panel)

A standalone, offline Node.js tool for issuing and verifying signed Nesaar licenses. It does not call a webhook or require a network connection. It uses Node's built-in Ed25519 crypto and SQLite modules; there are no npm dependencies.

> The Nesaar PHP application verifies these codes offline with Ed25519. Configure the matching public key in the PHP application's `.env` as `LICENSE_PUBLIC_KEY_B64`; never copy the private key to the customer server.

## Requirements

- Node.js 22.5 or newer (`node:sqlite` is built in; Node may print its experimental-feature warning).
- The repository's `database/Centers.sql`, or another SQL file with `INSERT` rows in the same `(CenterID, Center, Provinces)` shape.

## First-time setup

From this directory:

```sh
node cli.js init
```

This creates:

- `keys/private.pem` — the signing key. Keep it private, back it up securely, and never send it to buyers or put it on the public web server.
- `keys/public.pem` — the verification key. The command also prints the raw Ed25519 public key as base64 for later integration into the PHP app.
- `licenses.sqlite` — local issuance ledger containing license and optional buyer details.

The local PEM key files and database are excluded from Git. The database includes buyer names and phone numbers, so keep it private as well. Store an additional encrypted backup of the private key: if it is lost, previously issued licenses can still be verified with the public key, but you cannot issue new licenses with the same identity.

`init` also imports centers from `../database/Centers.sql`. To refresh or import another file:

```sh
node cli.js import-centers [path/to/Centers.sql]
```

## Commands

List centers or search by ID, name, or province:

```sh
node cli.js centers
node cli.js centers هریس
```

Issue a permanent license:

```sh
node cli.js issue --center 1412 --type permanent --buyer "Buyer name" --phone 09120000000
```

Issue an annual license:

```sh
node cli.js issue --center 1412 --type annual --buyer "Buyer name" --phone 09120000000
```

Annual expiry is fixed at issue time (one calendar year later); reinstalling or activating the same code again does not extend it. Issuing the same center/type again returns its existing unexpired code instead of creating a duplicate. After an annual license expires, issuing that center/type creates the renewal code.

Verify a received code (paste the whole code as one argument):

```sh
node cli.js verify 'NSR1.payload.signature'
```

A valid signature with an expired annual term is reported as `EXPIRED` and returns exit code 2. Invalid codes return a nonzero exit code.

List the local issue ledger:

```sh
node cli.js list
```

## Local web panel

After initializing the signing keys and local database with `node cli.js init`, create a local `.env` file containing `LICENSE_UI_PASSWORD` set to a unique password of at least 16 characters. Do not commit this file. Then run:

```sh
npm start
```

Open `http://127.0.0.1:8787`. The web panel is bound to localhost only. It supports center search/selection, permanent and annual issuance, one-click copying of issued codes, signature verification, and viewing the local ledger. Successful issuance details are shown in Persian with Jalali dates, and the ledger is rendered as a Persian/Vazir table. Repeating an issue request for an already licensed center returns the prior code. Stop it with Ctrl+C. See [`WEB_UI_GUIDE.fa.md`](WEB_UI_GUIDE.fa.md) for the Persian step-by-step guide.

## License format and security

The code contains a versioned JSON payload and an Ed25519 signature. The signature binds the license ID, center ID and official center name, license type, issue timestamp, and (for annual licenses) expiry timestamp. The issuer signs with the private key; the PHP application verifies signatures with PHP Sodium and the public key without contacting any server. Set `LICENSE_PUBLIC_KEY_B64` in the PHP application's environment using the raw base64 public key printed by `node cli.js init`.

Issuing does not contact an authority and does not enforce one-time activation. The same code can be reused for multiple installations, as requested. Offline licenses cannot be remotely revoked, and a buyer with access to the PHP source can alter local validation; signatures prevent creating a different valid license without the private key, not modifying the application itself.

Codes are longer than a short numeric PIN because the signature itself is 64 bytes. They are suitable for copy/paste and may span multiple SMS segments. Do not shorten them by embedding a shared secret in the application.
