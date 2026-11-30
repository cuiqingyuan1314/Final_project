# Security review

MilestoneEscrow.sol · 29 November 2026 · TANGYan · 21385001

## Scope and method

The review covers the production contract, its state transitions, Ether accounting and external call. Slither 0.11.6 ran 102 detectors using native Solidity 0.8.30, optimizer enabled with 200 runs, EVM Shanghai. Automated tests exercise role checks, deadline boundaries, repeated operations, rejecting receivers, reentrant calls and mixed agreement histories. Test helpers are attack fixtures and are excluded from the production deployment and Slither scope.

Reproduce with native `solc` 0.8.30 on PATH:

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r audit/requirements.txt
slither contracts/MilestoneEscrow.sol --solc solc \
  --solc-args '--optimize --optimize-runs 200 --evm-version shanghai' \
  --json /tmp/slither-rerun.json
pnpm test
```

Slither returns a nonzero exit status when detectors report results. The JSON `success` field records whether analysis completed. The initial scan reported 14 results; the final scan reported 11: eight timestamp notices, two loop-cost notices and one low-level-call notice. The final scan reports zero High and zero Medium results. The interpretations below are part of the review.

## A01 Withdrawal guard recognition

- Tool severity: High (`reentrancy-eth`). Manual assessment: the original inline lock and checks-effects-interactions already prevented a second withdrawal.
- Location: `withdraw`, originally lines 183-195; final lines 190-199; `nonReentrant`, lines 68-73.
- Impact considered: a receiver could attempt to withdraw the same credit again while the outer call was executing. Slither identified the lock reset after the external call.
- Change: express the existing lock as a `nonReentrant` modifier. The caller's credit and total credit liability remain reduced before the call. The guard is reset after a successful body; a revert restores its previous value.
- Status: the final scan no longer reports this detector. This is a guard refactoring, not evidence that the original contract was exploitable.
- Retest: T21 rejects the nested withdrawal while paying the outer amount once. T24 permits a separate timeout settlement during a callback and preserves the newly created credit. T19 confirms transfer failure restores all state.

## A02 Explicit budget initialization

- Tool severity: Medium (`uninitialized-local`). Manual assessment: Solidity initializes a local uint256 to zero, so the original sum was correct.
- Location: `createAgreement`, line 86.
- Impact considered: an incorrect initial budget could invalidate the required deposit.
- Change: initialize `budget = 0` explicitly.
- Status: detector cleared in the final scan.
- Retest: T01 verifies the sums of one and five milestones; T03 rejects both insufficient and excessive deposits.

## A03 Withdrawal event ordering

- Tool severity: Low (`reentrancy-events`). Manual assessment: callback events could appear before the outer withdrawal event, which makes event order less direct for clients reconstructing the history.
- Location: `withdraw`, line 196.
- Change: emit Withdrawal after reducing the credit and before making the external call. A failed transfer reverts the event together with the state changes.
- Status: detector cleared in the final scan.
- Retest: T24 verifies Withdrawal precedes MilestoneSettled and AgreementClosed during callback settlement. T19 verifies the failed transaction has zero logs. T18 verifies the successful event amount.

## A04 Timestamp dependence

- Tool severity: Low (`timestamp`, eight results).
- Location: `createAgreement`, `acceptAgreement`, `expireUnaccepted`, `submitEvidence`, `approve`, `dispute`, `resolveDispute`, `settleTimeout`.
- Impact: the block timestamp and transaction inclusion order decide which deadline branch is available. A transaction submitted before a deadline may be included after it.
- Control: participant actions require time < deadline; timeout actions require time >= deadline. Acceptance, review and arbitration use day-scale windows. Timestamps do not provide randomness.
- Status: retained as a required timing dependency. Users should submit actions before the end of the window.
- Retest: T04 checks configured deadline ordering. T08, T10, T12 and T15 each test t-1, t and t+1.

## A05 Bounded settlement loop

- Tool severity: Informational (`costly-loop`, two results).
- Location: `expireUnaccepted`, lines 115-122, and `_settle`, lines 230-246.
- Impact considered: unbounded storage updates could exceed the block gas limit and prevent refunds.
- Control: creation accepts at most five milestones, so the refund loop has at most five iterations. No external call occurs inside it.
- Status: retained bounded implementation; no unbounded work is introduced by the number of agreements.
- Retest: T01 permits five milestones, T03 rejects six, and T08b/T08c refund all five in one transaction.

## A06 Checked low-level Ether call

- Tool severity: Informational (`low-level-calls`).
- Location: `withdraw`, line 197.
- Impact: the recipient executes arbitrary code or rejects payment.
- Control: credit ownership, nonzero recipient, checks-effects-interactions, the withdrawal lock and a checked return value. An account can choose a different recipient; settlement creates credits without calling recipients.
- Status: retained intentionally to support contract recipients.
- Retest: T18-T21 verify ownership, redirection, failure recovery, rejecting receivers and reentry. T24 verifies callback settlement accounting.

## Manual review

**Roles and states.** All three addresses are distinct and nonzero. Only the freelancer accepts and submits; only the client approves or disputes; only the arbitrator resolves. Roles and amounts are fixed after creation. `_active` and milestone-state checks prevent settlement of a closed agreement or an already settled milestone. An outsider may trigger an eligible timeout but cannot select its recipients or split.

**Accounting and arithmetic.** Creation requires exact funding. `_settle` transfers the milestone amount from totalEscrow to totalCredits exactly once. Arbitration awards are bounded by the milestone amount. Integer division in arbitration expiry rounds the worker share down; subtraction assigns the remainder to the client. Solidity checked arithmetic applies throughout. Tests reconstruct liabilities from each stored milestone and each credit owner, rather than trusting the aggregate counters alone. T23 also compares payout amounts with an independent seeded model.

**Forced Ether.** Ether forced into the contract does not create a credit. The liability invariant is totalEscrow + totalCredits <= contract balance. T22 confirms that a 17 wei surplus remains after the legitimate 100 wei payout. There is no surplus-withdrawal authority.

**Availability.** Inactive parties can be handled through public timeout functions. Timeout execution needs an on-chain transaction and gas; time passing alone does not submit one. Rejected transfers affect the withdrawing transaction, while settlement and other credits remain usable. Contract loops are bounded by five milestones.

**Trust and evidence.** The arbitrator is trusted to judge work quality and may allocate the full amount to either participant. The contract restricts payments to the client and freelancer. A hash commits to a particular file; it neither stores that file nor proves its quality or availability. Public hashes may reveal guessed low-entropy content, so demonstrations use synthetic descriptions.

**Emergency controls.** There is no privileged owner, pause, upgrade or administrative withdrawal function. Agreement rules remain fixed for existing deposits. A change of rules requires a new contract deployment. This keeps participant permissions simple and makes review of the deployed version important.

## Evidence

- `slither-before.json` and `slither-before.txt`: initial detector output.
- `remediation.patch`: changes applied after the initial scan.
- `slither-final.json` and `slither-final.txt`: final detector output.
- `../tests/results/test-results.json`: per-case expected and observed outcomes.
- `../tests/results.log`: actual test-run output.
