# Milestone-Based Escrow for Freelance Services

TANGYan · 21385001 · CSIT5760 Individual Project

Fully funded Ether agreements with 1-5 milestones, client approval, arbitration, timeout settlement and pull withdrawals.

## Run locally

Node.js 22 or later and pnpm 11.25.0. Tested with Node v24.22.3.

```sh
pnpm install --frozen-lockfile
pnpm compile
pnpm test
pnpm demo
```

Tests use an in-memory Ganache chain. `pnpm demo` executes approval and dispute settlement, then withdraws both parties' credits. Results are written to `tests/results/test-results.json` and `deployment/local-demo.json`. The optional native µWS module may use its JavaScript fallback on recent Node versions.

## Contract and deployment

Sepolia (chain ID 11155111): `0x1Df7dEDE6117086A5D6a7c01ABcAEB1e5bC78407`

Verified source: https://sepolia.etherscan.io/address/0x1Df7dEDE6117086A5D6a7c01ABcAEB1e5bC78407#code

Deployment and demonstration receipts: `deployment/sepolia.json`.

Compile settings: Solidity 0.8.30, optimizer enabled with 200 runs, EVM Shanghai. There are no constructor arguments or linked libraries.

For a new Sepolia deployment, use three distinct test accounts. `ACCOUNTS_FILE` points to a local JSON file outside this project with `client`, `freelancer` and `arbitrator` objects, each containing a `privateKey` field. Fund the client address with at least 0.003 Sepolia ETH; the script also checks the current fee estimate. It funds the two other roles with 0.0005 Sepolia ETH each.

```sh
export SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
export ACCOUNTS_FILE=/absolute/path/to/sepolia-accounts.json
pnpm deploy:sepolia
pnpm verify
```

`pnpm verify` reads `ETHERSCAN_API_KEY` from the environment. Alternatively, use Etherscan's Solidity Standard JSON Input verification with `deployment/standard-input.json`, compiler `v0.8.30+commit.73712a01`, and MIT license. The deployment script checks the Sepolia chain ID and compares the deployed runtime with the compiled runtime. An existing `deployment/sepolia.json` stops another deployment so its receipts can be inspected first.

## Interaction

1. Client: `createAgreement(freelancer, arbitrator, amounts, deadlines)` with the exact total as transaction value. Deadlines are Unix seconds, strictly increasing and after the two-day acceptance window.
2. Freelancer: `acceptAgreement(id)`, then `submitEvidence(id, milestoneId, evidenceHash)` before the milestone deadline. Milestone IDs start at 0.
3. Client: `approve(id, milestoneId)` or `dispute(id, milestoneId)` within three days of submission.
4. Arbitrator: `resolveDispute(id, milestoneId, freelancerAmount)` within seven days. The remainder goes to the client.
5. Anyone: `expireUnaccepted(id)` or `settleTimeout(id, milestoneId)` once the relevant deadline is reached.
6. Credit owner: `withdraw(recipient)`. Read states with `getAgreement`, `getMilestone`, `milestoneCount` and `credits`.

The scripted example uses two milestones of 0.00001 ETH each. The first is approved; the second is split 60/40. The worker receives 0.000016 ETH and the client receives 0.000004 ETH, before gas costs.

## Rules and security

The fixed, distinct roles are client, freelancer and arbitrator. Missing acceptance or submission refunds the client; expired review pays the freelancer; expired arbitration splits equally, with odd wei assigned to the client. Timeouts require a transaction. The arbitrator judges work quality; work files remain off-chain. Evidence hashes are public.

Settlement updates credits without sending Ether. Withdrawal uses checks-effects-interactions and a reentrancy guard. The contract has no owner, upgrade or pause function. Forced Ether remains surplus. Read `audit/security-review.md` for the findings and retests.

## Dependencies and files

- solc-js 0.8.30, ethers 6.15.0, Ganache 7.9.2; exact dependency resolutions are in `pnpm-lock.yaml`.
- Slither 0.11.6 and crytic-compile 0.4.2 for analysis; commands are in `audit/security-review.md`.
- The Solidity contract has no external imports. Documentation sources are listed in the report.
- `report.docx` and `report.pdf`: final report; `proposal.pdf`: submitted proposal.
- `contracts/`, `tests/`, `scripts/`, `deployment/`, `audit/`: code and reproducible evidence.
