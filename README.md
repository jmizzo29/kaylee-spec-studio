# Kaylee Spec Studio

Kaylee Spec Studio is a workplace tool for developers and product managers who need a backend contract signed off **before** anyone writes code.

A team picks a starter `.kle` contract (or pastes their own), runs a deterministic checker that names every missing piece, reads the five-line Spec Card in plain English, clicks **Approve Spec**, and then runs live HTTP checks against a target API. Sign-off records and verification runs are stored per user in AWS Amplify Gen 2 Data.

This app was built for the AWS Amplify Your Ideas hackathon, category `#workplace-efficiency`.

- Live app: https://main.d3kqu91swz8jt7.amplifyapp.com
- Source: https://github.com/jmizzo29/kaylee-spec-studio

## What it does

1. **Email sign-in** with Amplify Auth. Each person's contracts stay private to that account.
2. **Instant `.kle` checker.** No AI call. Missing header lines, auth, fields, stack, or routes are named in plain English.
3. **Spec Card.** When the checker prints `complete`, the studio shows the same four-line card Kaylee uses: App, Auth, Routes, Fields.
4. **Approve Spec.** Saves the `.kle` source, the Spec Card snapshot, the approver, and the timestamp.
5. **Live HTTP contract checks.** Signup, login, auth lock, create, and list run against a target URL, with a pass/fail breakdown. A built-in demo shop API is included so the flow can be tried without standing up a separate server.

## Stack

- Next.js (App Router), TypeScript, Tailwind CSS
- AWS Amplify Gen 2 Auth (email) and Data (`SpecContract`, `VerificationRun`)
- Amplify Hosting

## Data model

- `SpecContract` stores the `.kle` source, checker report, Spec Card snapshot, and human sign-off (`approver`, `approvedAt`).
- `VerificationRun` stores the target URL, pass/fail counts, and the per-check breakdown for one approved contract.

Both models use owner authorization. Only the signed-in creator can read or write their rows.

## Local development

You need Node.js 20 or newer, npm, and AWS credentials for the Amplify sandbox.

```bash
npm install
npx ampx sandbox --once
npm run dev
```

The sandbox writes `amplify_outputs.json`. The app cannot compile without that file. Do not commit it.

Open the local URL, create an account with email, pick **Shop orders**, confirm the checker prints `complete`, approve the spec, and run contract checks against the built-in demo shop.

## Deploy on AWS Amplify Hosting

The repo includes `amplify.yml`. The backend phase runs `npx ampx pipeline-deploy`, which deploys Auth and Data and writes `amplify_outputs.json` during the Amplify build. The frontend phase builds the Next.js app with artifacts in `.next`.

Connect this repository to an Amplify Hosting app, attach a service role that can deploy the Gen 2 backend, and deploy the `main` branch.

## Hackathon notes

- Category: workplace efficiency
- Region used for the first deploy: `us-east-1`
- Amplify free tier / Basic plan
- The checker and Spec Card are deterministic. Live checks talk to HTTP only; they do not inspect a remote database.
