// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Hexus: paid corrections for posts published on Walrus through Morse.
/// @notice An author backs a post with USDC (Arc's native currency). A reader who finds a
///         mistake files a report; if the author fixes it, the author pays the reader a
///         fixed check out of the post's fund in the same transaction that records the fix.
///         Every legitimate revision of a post is committed here by content hash, so any
///         Morse revision with no matching commitment is visible as a silent edit.
contract Hexus {
    /// 2.56 USDC. Arc's native balance has 18 decimals.
    uint256 public constant CHECK = 2.56 ether;
    /// The smallest fund a post can be backed with: enough for one check.
    uint256 public constant MIN_FUND = CHECK;
    /// 0.32 USDC a reader puts down with each report: Knuth's price for a "valuable suggestion".
    /// Refunded with the check; burned if the author rejects, so rejecting never pays the author.
    uint256 public constant DEPOSIT = 0.32 ether;
    address public constant BURN = 0x000000000000000000000000000000000000dEaD;

    enum ReportStatus { None, Open, Paid, Rejected }

    struct Post {
        address author;
        uint96 openReports;
        uint256 fund;
        uint256 checksPaid;
        /// keccak256(abi.encode(publicationId, collection, entryId)) of the Morse entry.
        bytes32 morseRef;
    }

    struct Report {
        uint256 postId;
        address reporter;
        ReportStatus status;
        uint64 filedAt;
        /// keccak256 of the exact quoted text the reader says is wrong.
        bytes32 quoteHash;
    }

    Post[] internal _posts;
    Report[] internal _reports;
    uint256 public checksIssued;
    mapping(bytes32 => uint256) public postIdByRef; // id + 1, 0 = none
    /// First finder wins: postId => quoteHash => reportId + 1 while that report is open or paid.
    mapping(uint256 => mapping(bytes32 => uint256)) public claimByQuote;
    /// Deposits of open reports, held apart from every post's fund.
    uint256 public heldDeposits;

    event PostBacked(uint256 indexed postId, address indexed author, bytes32 indexed morseRef, bytes32 contentHash, uint256 amount);
    event FundAdded(uint256 indexed postId, address indexed from, uint256 amount);
    event FundWithdrawn(uint256 indexed postId, uint256 amount);
    event ReportFiled(uint256 indexed reportId, uint256 indexed postId, address indexed reporter, bytes32 quoteHash);
    event CheckPaid(uint256 indexed reportId, uint256 indexed postId, address indexed reporter, uint256 checkNumber, bytes32 contentHash, uint256 amount);
    event ReportRejected(uint256 indexed reportId, uint256 indexed postId, string reason);
    event EditRecorded(uint256 indexed postId, bytes32 contentHash, string note);

    error NotAuthor();
    error AlreadyBacked();
    error FundTooSmall();
    error UnknownPost();
    error UnknownReport();
    error ReportNotOpen();
    error OwnReport();
    error FundEmpty();
    error ReportsOpen();
    error TransferFailed();
    error EmptyHash();
    error WrongDeposit();
    error AlreadyReported(uint256 reportId);

    // ---------------------------------------------------------------- author

    /// Back a post. `contentHash` is keccak256 of the exact bytes of revision 0 on Walrus.
    function backPost(bytes32 morseRef, bytes32 contentHash) external payable returns (uint256 postId) {
        if (morseRef == bytes32(0) || contentHash == bytes32(0)) revert EmptyHash();
        if (postIdByRef[morseRef] != 0) revert AlreadyBacked();
        if (msg.value < MIN_FUND) revert FundTooSmall();
        postId = _posts.length;
        _posts.push(Post({author: msg.sender, openReports: 0, fund: msg.value, checksPaid: 0, morseRef: morseRef}));
        postIdByRef[morseRef] = postId + 1;
        emit PostBacked(postId, msg.sender, morseRef, contentHash, msg.value);
    }

    /// Anyone may add to a post's fund (a reader who wants corrections to keep coming).
    function addFund(uint256 postId) external payable {
        Post storage p = _post(postId);
        p.fund += msg.value;
        emit FundAdded(postId, msg.sender, msg.value);
    }

    /// Accept a report: the fixed text is committed by hash and the reporter is paid.
    function payCheck(uint256 reportId, bytes32 contentHash) external {
        if (contentHash == bytes32(0)) revert EmptyHash();
        Report storage r = _report(reportId);
        Post storage p = _posts[r.postId];
        if (msg.sender != p.author) revert NotAuthor();
        if (r.status != ReportStatus.Open) revert ReportNotOpen();
        if (p.fund < CHECK) revert FundEmpty();
        r.status = ReportStatus.Paid;
        p.openReports -= 1;
        p.fund -= CHECK;
        p.checksPaid += 1;
        checksIssued += 1;
        heldDeposits -= DEPOSIT;
        emit CheckPaid(reportId, r.postId, r.reporter, checksIssued, contentHash, CHECK);
        (bool ok,) = r.reporter.call{value: CHECK + DEPOSIT}("");
        if (!ok) revert TransferFailed();
    }

    /// Decline a report, with a short public reason. The reader's deposit is burned, and the
    /// quote becomes reportable again by someone else. If the author later removes the
    /// rejected text anyway, readers of the post see that revision as dodged.
    function rejectReport(uint256 reportId, string calldata reason) external {
        Report storage r = _report(reportId);
        Post storage p = _posts[r.postId];
        if (msg.sender != p.author) revert NotAuthor();
        if (r.status != ReportStatus.Open) revert ReportNotOpen();
        r.status = ReportStatus.Rejected;
        p.openReports -= 1;
        heldDeposits -= DEPOSIT;
        delete claimByQuote[r.postId][r.quoteHash];
        emit ReportRejected(reportId, r.postId, reason);
        (bool ok,) = BURN.call{value: DEPOSIT}("");
        if (!ok) revert TransferFailed();
    }

    /// Record an edit the author makes on their own (no reader involved).
    function recordEdit(uint256 postId, bytes32 contentHash, string calldata note) external {
        if (contentHash == bytes32(0)) revert EmptyHash();
        Post storage p = _post(postId);
        if (msg.sender != p.author) revert NotAuthor();
        emit EditRecorded(postId, contentHash, note);
    }

    /// Withdraw from the fund. Locked while any report is waiting for an answer, so an
    /// author cannot drain the fund to dodge a check.
    function withdraw(uint256 postId, uint256 amount) external {
        Post storage p = _post(postId);
        if (msg.sender != p.author) revert NotAuthor();
        if (p.openReports != 0) revert ReportsOpen();
        if (amount > p.fund) revert FundEmpty();
        p.fund -= amount;
        emit FundWithdrawn(postId, amount);
        (bool ok,) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    // ---------------------------------------------------------------- reader

    /// File a report. `quoteHash` is keccak256 of the exact text the reader says is wrong;
    /// the full report (quote, what is wrong, suggested fix) is stored on Walrus afterwards
    /// as a Morse entry named `report-<reportId>`.
    /// Send exactly DEPOSIT with it. Only the first reader to report a given quote on a post
    /// can hold it; a duplicate is refused while the first report is open or paid.
    function fileReport(uint256 postId, bytes32 quoteHash) external payable returns (uint256 reportId) {
        if (quoteHash == bytes32(0)) revert EmptyHash();
        if (msg.value != DEPOSIT) revert WrongDeposit();
        Post storage p = _post(postId);
        if (msg.sender == p.author) revert OwnReport();
        uint256 claim = claimByQuote[postId][quoteHash];
        if (claim != 0) revert AlreadyReported(claim - 1);
        reportId = _reports.length;
        claimByQuote[postId][quoteHash] = reportId + 1;
        heldDeposits += DEPOSIT;
        _reports.push(Report({postId: postId, reporter: msg.sender, status: ReportStatus.Open, filedAt: uint64(block.timestamp), quoteHash: quoteHash}));
        p.openReports += 1;
        emit ReportFiled(reportId, postId, msg.sender, quoteHash);
    }

    // ---------------------------------------------------------------- views

    function posts(uint256 postId) external view returns (Post memory) {
        return _post(postId);
    }

    function reports(uint256 reportId) external view returns (Report memory) {
        return _report(reportId);
    }

    function postCount() external view returns (uint256) {
        return _posts.length;
    }

    function reportCount() external view returns (uint256) {
        return _reports.length;
    }

    function _post(uint256 postId) internal view returns (Post storage) {
        if (postId >= _posts.length) revert UnknownPost();
        return _posts[postId];
    }

    function _report(uint256 reportId) internal view returns (Report storage) {
        if (reportId >= _reports.length) revert UnknownReport();
        return _reports[reportId];
    }
}
