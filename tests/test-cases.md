# Test cases

Run: 2026-11-29T00:18:21.669Z · v24.22.3 · Ganache 7.9.2 · chain 1337

Result: 33/33 passed.

## T01 Full funding and creation events

**Preconditions:** Fresh contract

**Input and steps:** Create budgets of 100 and 15 wei with one and five milestones

**Expected:** IDs 1 and 2; budgets and milestone counts match; AgreementCreated records roles and deposit

**Actual:** IDs 1 and 2; budgets and milestone counts match; AgreementCreated records roles and deposit

**Status:** PASS

## T02 Role validation

**Preconditions:** Fresh contract

**Input and steps:** Try zero freelancer, zero arbitrator and each pair of equal roles

**Expected:** All five calls revert InvalidAddress; no agreement created

**Actual:** All five calls revert InvalidAddress; no agreement created

**Status:** PASS

## T03 Milestone and deposit validation

**Preconditions:** Fresh contract

**Input and steps:** Try 0/6 milestones, unequal array lengths, zero amount, underpayment and overpayment

**Expected:** InvalidMilestones or InvalidAmount; deposit remains zero

**Actual:** InvalidMilestones or InvalidAmount; deposit remains zero

**Status:** PASS

## T04 Deadline ordering

**Preconditions:** Fresh contract

**Input and steps:** Try first deadline at/before acceptance, equal/decreasing deadlines; create at acceptance plus one second

**Expected:** InvalidDeadline for invalid arrays; the minimum valid deadline succeeds

**Actual:** InvalidDeadline for invalid arrays; the minimum valid deadline succeeds

**Status:** PASS

## T05 Unknown identifiers

**Preconditions:** Fresh contract and one valid agreement

**Input and steps:** Query ID 0/1 before creation; query milestone 1/999 after creation; call state-changing functions with unknown IDs

**Expected:** InvalidAgreement and InvalidMilestone errors

**Actual:** InvalidAgreement and InvalidMilestone errors

**Status:** PASS

## T06 Acceptance authorization and duplicates

**Preconditions:** Awaiting agreement

**Input and steps:** Outsider accepts; freelancer accepts; freelancer accepts again; call unaccepted timeout

**Expected:** Unauthorized, then Active and AgreementAccepted, then InvalidState

**Actual:** Unauthorized, then Active and AgreementAccepted, then InvalidState

**Status:** PASS

## T07 Unaccepted agreements block work

**Preconditions:** Awaiting agreement

**Input and steps:** Attempt submit, approve, dispute, resolve and milestone timeout

**Expected:** All calls revert InvalidState

**Actual:** All calls revert InvalidState

**Status:** PASS

## T08a Acceptance deadline boundary

**Preconditions:** Awaiting five-milestone agreement

**Input and steps:** Set timestamp to acceptance deadline - 1 second; try acceptance and timeout

**Expected:** Acceptance succeeds; timeout reverts TooEarly

**Actual:** Acceptance succeeds; timeout reverts TooEarly

**Status:** PASS

## T08b Acceptance deadline boundary

**Preconditions:** Awaiting five-milestone agreement

**Input and steps:** Set timestamp to acceptance deadline  second; try acceptance and timeout

**Expected:** Acceptance reverts DeadlinePassed; outsider timeout refunds 15 wei and closes all five milestones

**Actual:** Acceptance reverts DeadlinePassed; outsider timeout refunds 15 wei and closes all five milestones

**Status:** PASS

## T08c Acceptance deadline boundary

**Preconditions:** Awaiting five-milestone agreement

**Input and steps:** Set timestamp to acceptance deadline  + 1 second; try acceptance and timeout

**Expected:** Acceptance reverts DeadlinePassed; outsider timeout refunds 15 wei and closes all five milestones

**Actual:** Acceptance reverts DeadlinePassed; outsider timeout refunds 15 wei and closes all five milestones

**Status:** PASS

## T09 Evidence and state validation

**Preconditions:** Active agreement

**Input and steps:** Submit as outsider; submit zero hash; approve/dispute/resolve before submission; submit valid hash; submit again

**Expected:** Unauthorized, InvalidEvidence and InvalidState errors; evidence and three-day review recorded once

**Actual:** Unauthorized, InvalidEvidence and InvalidState errors; evidence and three-day review recorded once

**Status:** PASS

## T10a Submission deadline boundary

**Preconditions:** Active funded milestone

**Input and steps:** Set timestamp to submission deadline offset -1; submit and timeout

**Expected:** Submission succeeds and timeout is TooEarly

**Actual:** Submission succeeds and timeout is TooEarly

**Status:** PASS

## T10b Submission deadline boundary

**Preconditions:** Active funded milestone

**Input and steps:** Set timestamp to submission deadline offset 0; submit and timeout

**Expected:** Submission is DeadlinePassed; outsider timeout credits client 100 wei

**Actual:** Submission is DeadlinePassed; outsider timeout credits client 100 wei

**Status:** PASS

## T10c Submission deadline boundary

**Preconditions:** Active funded milestone

**Input and steps:** Set timestamp to submission deadline offset 1; submit and timeout

**Expected:** Submission is DeadlinePassed; outsider timeout credits client 100 wei

**Actual:** Submission is DeadlinePassed; outsider timeout credits client 100 wei

**Status:** PASS

## T11 Approval and repeated settlement

**Preconditions:** Submitted milestone

**Input and steps:** Try outsider approval/dispute; client approves; retry all settlement and work functions

**Expected:** Only client succeeds; worker credit 100; MilestoneSettled and AgreementClosed; repeated calls InvalidState

**Actual:** Only client succeeds; worker credit 100; MilestoneSettled and AgreementClosed; repeated calls InvalidState

**Status:** PASS

## T12a Review deadline boundary

**Preconditions:** Two submitted milestones

**Input and steps:** At review deadline offset -1, attempt approval, dispute and timeout

**Expected:** Approval and dispute succeed on separate milestones; timeout is TooEarly

**Actual:** Approval and dispute succeed on separate milestones; timeout is TooEarly

**Status:** PASS

## T12b Review deadline boundary

**Preconditions:** Two submitted milestones

**Input and steps:** At review deadline offset 0, attempt approval, dispute and timeout

**Expected:** Approval and dispute are DeadlinePassed; timeout credits worker 200 wei

**Actual:** Approval and dispute are DeadlinePassed; timeout credits worker 200 wei

**Status:** PASS

## T12c Review deadline boundary

**Preconditions:** Two submitted milestones

**Input and steps:** At review deadline offset 1, attempt approval, dispute and timeout

**Expected:** Approval and dispute are DeadlinePassed; timeout credits worker 200 wei

**Actual:** Approval and dispute are DeadlinePassed; timeout credits worker 200 wei

**Status:** PASS

## T13 Arbitration access, bounds and duplicate dispute

**Preconditions:** Submitted milestone

**Input and steps:** Open dispute; repeat dispute/approve; outsider resolves; arbitrator awards amount plus one; award 37

**Expected:** DisputeOpened; invalid state/role/amount rejected; worker 37 and client 63 wei

**Actual:** DisputeOpened; invalid state/role/amount rejected; worker 37 and client 63 wei

**Status:** PASS

## T14a Arbitration endpoint awards

**Preconditions:** Disputed 100 wei milestone

**Input and steps:** Arbitrator awards 0 wei

**Expected:** Worker 0 wei; client 100 wei; agreement closes

**Actual:** Worker 0 wei; client 100 wei; agreement closes

**Status:** PASS

## T14b Arbitration endpoint awards

**Preconditions:** Disputed 100 wei milestone

**Input and steps:** Arbitrator awards 100 wei

**Expected:** Worker 100 wei; client 0 wei; agreement closes

**Actual:** Worker 100 wei; client 0 wei; agreement closes

**Status:** PASS

## T15a Arbitration deadline boundary

**Preconditions:** Disputed milestone

**Input and steps:** At arbitration deadline offset -1, try resolution and timeout

**Expected:** Resolution succeeds; timeout is TooEarly

**Actual:** Resolution succeeds; timeout is TooEarly

**Status:** PASS

## T15b Arbitration deadline boundary

**Preconditions:** Disputed milestone

**Input and steps:** At arbitration deadline offset 0, try resolution and timeout

**Expected:** Resolution is DeadlinePassed; timeout splits 50/50 wei

**Actual:** Resolution is DeadlinePassed; timeout splits 50/50 wei

**Status:** PASS

## T15c Arbitration deadline boundary

**Preconditions:** Disputed milestone

**Input and steps:** At arbitration deadline offset 1, try resolution and timeout

**Expected:** Resolution is DeadlinePassed; timeout splits 50/50 wei

**Actual:** Resolution is DeadlinePassed; timeout splits 50/50 wei

**Status:** PASS

## T16 Odd-wei timeout rounding

**Preconditions:** Two disputed milestones of 1 and 101 wei

**Input and steps:** Let both arbitration windows expire and settle

**Expected:** Worker receives 50 wei; client 52 wei; no dust remains locked

**Actual:** Worker receives 50 wei; client 52 wei; no dust remains locked

**Status:** PASS

## T17 Independent milestones and agreements

**Preconditions:** Two agreements with different clients and workers

**Input and steps:** Settle milestone 1 before 0; settle second agreement; attempt cross-agreement authorization; finish first

**Expected:** Balances and permissions stay separate; each agreement closes only after its final settlement

**Actual:** Balances and permissions stay separate; each agreement closes only after its final settlement

**Status:** PASS

## T18 Withdrawal ownership, recipient and duplicates

**Preconditions:** Worker credit 100 wei

**Input and steps:** Outsider withdraws; worker uses zero recipient; worker sends to a fresh account; retry withdrawal

**Expected:** NoCredit and InvalidAddress errors; recipient gains exactly 100 wei; Withdrawal event; no double withdrawal

**Actual:** NoCredit and InvalidAddress errors; recipient gains exactly 100 wei; Withdrawal event; no double withdrawal

**Status:** PASS

## T19 Failed transfers restore credit

**Preconditions:** Worker credit and rejecting receiver

**Input and steps:** Send a real withdrawal transaction to rejecting contract, then retry to another recipient

**Expected:** Failed transaction status 0; credit and totalCredits unchanged; retry succeeds

**Actual:** Failed transaction status 0; credit and totalCredits unchanged; retry succeeds

**Status:** PASS

## T20 Receiver cannot block settlement

**Preconditions:** Contract freelancer rejects Ether

**Input and steps:** Contract accepts and submits; client approves; contract withdraws to a different recipient

**Expected:** Approval succeeds without sending Ether; contract credit is withdrawable to chosen recipient

**Actual:** Approval succeeds without sending Ether; contract credit is withdrawable to chosen recipient

**Status:** PASS

## T21 Reentrant withdrawal

**Preconditions:** Contract freelancer owns 100 wei credit

**Input and steps:** Receiver callback attempts withdraw during its own withdrawal

**Expected:** Callback attempted and rejected; outer withdrawal succeeds once; balance and credit become zero

**Actual:** Callback attempted and rejected; outer withdrawal succeeds once; balance and credit become zero

**Status:** PASS

## T22 Forced Ether and surplus accounting

**Preconditions:** Active 100 wei escrow

**Input and steps:** Force 17 wei into contract; approve and withdraw the 100 wei budget

**Expected:** Unsolicited Ether creates no credit; liability accounting holds with 17 wei surplus

**Actual:** Unsolicited Ether creates no credit; liability accounting holds with 17 wei surplus

**Status:** PASS

## T23 Model-based mixed settlement sequence

**Preconditions:** Eight agreements, one to five milestones each

**Input and steps:** Use fixed seed 5760 for amounts and settlement paths; compare each state and credit to independent model

**Expected:** Every transition conserves the modeled budget; final withdrawals leave zero liabilities and zero balance

**Actual:** Every transition conserves the modeled budget; final withdrawals leave zero liabilities and zero balance

**Status:** PASS

## T24 Settlement during a withdrawal callback

**Preconditions:** Contract freelancer has credit and a second submitted milestone

**Input and steps:** Withdraw first credit while callback settles expired review on second milestone; withdraw new credit

**Expected:** First transfer pays 100 wei; new 200 wei credit survives; second withdrawal pays 200 wei; accounting balances

**Actual:** First transfer pays 100 wei; new 200 wei credit survives; second withdrawal pays 200 wei; accounting balances

**Status:** PASS
