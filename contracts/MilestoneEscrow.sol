// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title Milestone-Based Escrow for Freelance Services
/// @notice Fully funded agreements with acceptance, review and arbitration deadlines.
contract MilestoneEscrow {
    uint256 public constant MAX_MILESTONES = 5;
    uint256 public constant ACCEPTANCE_PERIOD = 2 days;
    uint256 public constant REVIEW_PERIOD = 3 days;
    uint256 public constant ARBITRATION_PERIOD = 7 days;

    enum AgreementState { AwaitingAcceptance, Active, Closed }
    enum MilestoneState { Funded, Submitted, Disputed, Settled }
    enum SettlementReason { Approved, NotAccepted, NotSubmitted, ReviewExpired, Arbitrated, ArbitrationExpired }

    struct Agreement {
        address client;
        address freelancer;
        address arbitrator;
        uint256 acceptanceDeadline;
        uint256 remaining;
        uint256 unsettledCount;
        AgreementState state;
    }
    struct Milestone {
        uint256 amount;
        uint256 submissionDeadline;
        uint256 reviewDeadline;
        uint256 arbitrationDeadline;
        bytes32 evidenceHash;
        MilestoneState state;
    }

    uint256 public nextAgreementId = 1;
    uint256 public totalEscrow;
    uint256 public totalCredits;
    mapping(uint256 => Agreement) private agreements;
    mapping(uint256 => Milestone[]) private milestones;
    mapping(address => uint256) public credits;
    bool private withdrawing;

    error InvalidAddress();
    error InvalidMilestones();
    error InvalidAmount();
    error InvalidDeadline();
    error InvalidAgreement();
    error InvalidMilestone();
    error Unauthorized();
    error InvalidState();
    error DeadlinePassed();
    error TooEarly();
    error InvalidEvidence();
    error NoCredit();
    error ReentrantCall();
    error TransferFailed();

    event AgreementCreated(uint256 indexed agreementId, address indexed client, address indexed freelancer,
        address arbitrator, uint256 budget, uint256 acceptanceDeadline);
    event AgreementAccepted(uint256 indexed agreementId);
    event EvidenceSubmitted(uint256 indexed agreementId, uint256 indexed milestoneId, bytes32 evidenceHash,
        uint256 reviewDeadline);
    event DisputeOpened(uint256 indexed agreementId, uint256 indexed milestoneId, uint256 arbitrationDeadline);
    event MilestoneSettled(uint256 indexed agreementId, uint256 indexed milestoneId,
        uint256 freelancerAmount, uint256 clientAmount, SettlementReason reason);
    event AgreementClosed(uint256 indexed agreementId);
    event Withdrawal(address indexed account, address indexed recipient, uint256 amount);

    modifier nonReentrant() {
        if (withdrawing) revert ReentrantCall();
        withdrawing = true;
        _;
        withdrawing = false;
    }

    /// @notice Create an agreement and deposit the exact sum of its milestone amounts.
    /// @param deadlines Strictly increasing submission deadlines, after the acceptance window.
    function createAgreement(address freelancer, address arbitrator, uint256[] calldata amounts,
        uint256[] calldata deadlines) external payable returns (uint256 id)
    {
        if (freelancer == address(0) || arbitrator == address(0) || freelancer == msg.sender ||
            arbitrator == msg.sender || arbitrator == freelancer) revert InvalidAddress();
        uint256 count = amounts.length;
        if (count == 0 || count > MAX_MILESTONES || count != deadlines.length) revert InvalidMilestones();
        uint256 acceptanceDeadline = block.timestamp + ACCEPTANCE_PERIOD;
        uint256 previousDeadline = acceptanceDeadline;
        uint256 budget = 0;
        for (uint256 i; i < count; ++i) {
            if (amounts[i] == 0) revert InvalidAmount();
            if (deadlines[i] <= previousDeadline) revert InvalidDeadline();
            budget += amounts[i];
            previousDeadline = deadlines[i];
        }
        if (msg.value != budget) revert InvalidAmount();
        id = nextAgreementId++;
        agreements[id] = Agreement(msg.sender, freelancer, arbitrator, acceptanceDeadline,
            budget, count, AgreementState.AwaitingAcceptance);
        for (uint256 i; i < count; ++i) {
            milestones[id].push(Milestone(amounts[i], deadlines[i], 0, 0, bytes32(0), MilestoneState.Funded));
        }
        totalEscrow += budget;
        emit AgreementCreated(id, msg.sender, freelancer, arbitrator, budget, acceptanceDeadline);
    }

    /// @notice The designated freelancer accepts all fixed agreement terms before the deadline.
    function acceptAgreement(uint256 id) external {
        Agreement storage a = _agreement(id);
        if (msg.sender != a.freelancer) revert Unauthorized();
        if (a.state != AgreementState.AwaitingAcceptance) revert InvalidState();
        if (block.timestamp >= a.acceptanceDeadline) revert DeadlinePassed();
        a.state = AgreementState.Active;
        emit AgreementAccepted(id);
    }

    /// @notice Refund every milestone to the client if the agreement was not accepted.
    function expireUnaccepted(uint256 id) external {
        Agreement storage a = _agreement(id);
        if (a.state != AgreementState.AwaitingAcceptance) revert InvalidState();
        if (block.timestamp < a.acceptanceDeadline) revert TooEarly();
        for (uint256 i; i < milestones[id].length; ++i) {
            _settle(id, i, a, milestones[id][i], 0, SettlementReason.NotAccepted);
        }
    }

    /// @notice Record a hash of the delivered work and start the client's review window.
    function submitEvidence(uint256 id, uint256 milestoneId, bytes32 evidenceHash) external {
        Agreement storage a = _active(id);
        if (msg.sender != a.freelancer) revert Unauthorized();
        Milestone storage m = _milestone(id, milestoneId);
        if (m.state != MilestoneState.Funded) revert InvalidState();
        if (evidenceHash == bytes32(0)) revert InvalidEvidence();
        if (block.timestamp >= m.submissionDeadline) revert DeadlinePassed();
        m.evidenceHash = evidenceHash;
        m.reviewDeadline = block.timestamp + REVIEW_PERIOD;
        m.state = MilestoneState.Submitted;
        emit EvidenceSubmitted(id, milestoneId, evidenceHash, m.reviewDeadline);
    }

    /// @notice Approve submitted work and credit its full payment to the freelancer.
    function approve(uint256 id, uint256 milestoneId) external {
        Agreement storage a = _active(id);
        if (msg.sender != a.client) revert Unauthorized();
        Milestone storage m = _milestone(id, milestoneId);
        if (m.state != MilestoneState.Submitted) revert InvalidState();
        if (block.timestamp >= m.reviewDeadline) revert DeadlinePassed();
        _settle(id, milestoneId, a, m, m.amount, SettlementReason.Approved);
    }

    /// @notice Ask the fixed arbitrator to divide a submitted milestone's payment.
    function dispute(uint256 id, uint256 milestoneId) external {
        Agreement storage a = _active(id);
        if (msg.sender != a.client) revert Unauthorized();
        Milestone storage m = _milestone(id, milestoneId);
        if (m.state != MilestoneState.Submitted) revert InvalidState();
        if (block.timestamp >= m.reviewDeadline) revert DeadlinePassed();
        m.arbitrationDeadline = block.timestamp + ARBITRATION_PERIOD;
        m.state = MilestoneState.Disputed;
        emit DisputeOpened(id, milestoneId, m.arbitrationDeadline);
    }

    /// @notice Award 0..milestone amount to the freelancer; the remainder goes to the client.
    function resolveDispute(uint256 id, uint256 milestoneId, uint256 freelancerAmount) external {
        Agreement storage a = _active(id);
        if (msg.sender != a.arbitrator) revert Unauthorized();
        Milestone storage m = _milestone(id, milestoneId);
        if (m.state != MilestoneState.Disputed) revert InvalidState();
        if (block.timestamp >= m.arbitrationDeadline) revert DeadlinePassed();
        if (freelancerAmount > m.amount) revert InvalidAmount();
        _settle(id, milestoneId, a, m, freelancerAmount, SettlementReason.Arbitrated);
    }

    /// @notice Settle an expired submission, review or arbitration window. Anyone may call.
    function settleTimeout(uint256 id, uint256 milestoneId) external {
        Agreement storage a = _active(id);
        Milestone storage m = _milestone(id, milestoneId);
        if (m.state == MilestoneState.Funded) {
            if (block.timestamp < m.submissionDeadline) revert TooEarly();
            _settle(id, milestoneId, a, m, 0, SettlementReason.NotSubmitted);
        } else if (m.state == MilestoneState.Submitted) {
            if (block.timestamp < m.reviewDeadline) revert TooEarly();
            _settle(id, milestoneId, a, m, m.amount, SettlementReason.ReviewExpired);
        } else if (m.state == MilestoneState.Disputed) {
            if (block.timestamp < m.arbitrationDeadline) revert TooEarly();
            _settle(id, milestoneId, a, m, m.amount / 2, SettlementReason.ArbitrationExpired);
        } else {
            revert InvalidState();
        }
    }

    /// @notice Withdraw the caller's entire credit to a nonzero recipient of their choice.
    function withdraw(address payable recipient) external nonReentrant {
        if (recipient == address(0)) revert InvalidAddress();
        uint256 amount = credits[msg.sender];
        if (amount == 0) revert NoCredit();
        credits[msg.sender] = 0;
        totalCredits -= amount;
        emit Withdrawal(msg.sender, recipient, amount);
        (bool success,) = recipient.call{value: amount}("");
        if (!success) revert TransferFailed();
    }

    function getAgreement(uint256 id) external view returns (Agreement memory) {
        return _agreement(id);
    }

    function getMilestone(uint256 id, uint256 milestoneId) external view returns (Milestone memory) {
        _agreement(id);
        return _milestone(id, milestoneId);
    }

    function milestoneCount(uint256 id) external view returns (uint256) {
        _agreement(id);
        return milestones[id].length;
    }

    function _agreement(uint256 id) private view returns (Agreement storage a) {
        if (id == 0 || id >= nextAgreementId) revert InvalidAgreement();
        return agreements[id];
    }

    function _active(uint256 id) private view returns (Agreement storage a) {
        a = _agreement(id);
        if (a.state != AgreementState.Active) revert InvalidState();
    }

    function _milestone(uint256 id, uint256 milestoneId) private view returns (Milestone storage m) {
        if (milestoneId >= milestones[id].length) revert InvalidMilestone();
        return milestones[id][milestoneId];
    }

    function _settle(uint256 id, uint256 milestoneId, Agreement storage a, Milestone storage m,
        uint256 freelancerAmount, SettlementReason reason) private
    {
        uint256 clientAmount = m.amount - freelancerAmount;
        m.state = MilestoneState.Settled;
        a.remaining -= m.amount;
        --a.unsettledCount;
        totalEscrow -= m.amount;
        totalCredits += m.amount;
        credits[a.freelancer] += freelancerAmount;
        credits[a.client] += clientAmount;
        emit MilestoneSettled(id, milestoneId, freelancerAmount, clientAmount, reason);
        if (a.unsettledCount == 0) {
            a.state = AgreementState.Closed;
            emit AgreementClosed(id);
        }
    }
}
