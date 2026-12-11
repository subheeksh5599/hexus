// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Hexus} from "../src/Hexus.sol";

contract RejectsPayment {
    Hexus immutable hexus;
    constructor(Hexus h) { hexus = h; }
    function report(uint256 postId) external returns (uint256) {
        return hexus.fileReport(postId, keccak256("q"));
    }
    receive() external payable { revert("no"); }
}

contract HexusTest is Test {
    Hexus hexus;
    address author = makeAddr("author");
    address reader = makeAddr("reader");
    address other = makeAddr("other");
    bytes32 ref = keccak256(abi.encode("0xpub", "posts", uint256(0)));

    function setUp() public {
        hexus = new Hexus();
        vm.deal(author, 100 ether);
        vm.deal(reader, 1 ether);
        vm.deal(other, 10 ether);
    }

    function _back(uint256 amount) internal returns (uint256) {
        vm.prank(author);
        return hexus.backPost{value: amount}(ref, keccak256("v0"));
    }

    function _report(uint256 postId) internal returns (uint256) {
        vm.prank(reader);
        return hexus.fileReport(postId, keccak256("the wrong line"));
    }

    function test_backPost_recordsAuthorAndFund() public {
        uint256 id = _back(10 ether);
        Hexus.Post memory p = hexus.posts(id);
        assertEq(p.author, author);
        assertEq(p.fund, 10 ether);
        assertEq(p.morseRef, ref);
        assertEq(hexus.postIdByRef(ref), id + 1);
    }

    function test_backPost_refusesSmallFund() public {
        vm.prank(author);
        vm.expectRevert(Hexus.FundTooSmall.selector);
        hexus.backPost{value: 2 ether}(ref, keccak256("v0"));
    }

    function test_backPost_refusesSecondBacking() public {
        _back(10 ether);
        vm.prank(other);
        vm.expectRevert(Hexus.AlreadyBacked.selector);
        hexus.backPost{value: 10 ether}(ref, keccak256("v0"));
    }

    function test_backPost_refusesEmptyContentHash() public {
        vm.prank(author);
        vm.expectRevert(Hexus.EmptyHash.selector);
        hexus.backPost{value: 10 ether}(ref, bytes32(0));
    }

    function test_backPost_emitsContentHash() public {
        vm.expectEmit(true, true, true, true);
        emit Hexus.PostBacked(0, author, ref, keccak256("v0"), 10 ether);
        _back(10 ether);
    }

    function test_backPost_refusesEmptyRef() public {
        vm.prank(author);
        vm.expectRevert(Hexus.EmptyHash.selector);
        hexus.backPost{value: 10 ether}(bytes32(0), keccak256("v0"));
    }

    function test_payCheck_paysReaderExactly256() public {
        uint256 id = _back(10 ether);
        uint256 r = _report(id);
        uint256 before = reader.balance;
        vm.prank(author);
        hexus.payCheck(r, keccak256("fixed text"));
        assertEq(reader.balance - before, 2.56 ether);
        assertEq(hexus.posts(id).fund, 10 ether - 2.56 ether);
        assertEq(hexus.posts(id).checksPaid, 1);
        assertEq(hexus.checksIssued(), 1);
        assertEq(uint8(hexus.reports(r).status), uint8(Hexus.ReportStatus.Paid));
        assertEq(hexus.posts(id).openReports, 0);
    }

    function test_payCheck_emitsCommitment() public {
        uint256 id = _back(10 ether);
        uint256 r = _report(id);
        vm.expectEmit(true, true, true, true);
        emit Hexus.CheckPaid(r, id, reader, 1, keccak256("fixed"), 2.56 ether);
        vm.prank(author);
        hexus.payCheck(r, keccak256("fixed"));
    }

    function test_payCheck_onlyAuthor() public {
        uint256 id = _back(10 ether);
        uint256 r = _report(id);
        vm.prank(other);
        vm.expectRevert(Hexus.NotAuthor.selector);
        hexus.payCheck(r, keccak256("x"));
    }

    function test_payCheck_cannotPayTwice() public {
        uint256 id = _back(10 ether);
        uint256 r = _report(id);
        vm.startPrank(author);
        hexus.payCheck(r, keccak256("x"));
        vm.expectRevert(Hexus.ReportNotOpen.selector);
        hexus.payCheck(r, keccak256("x"));
        vm.stopPrank();
    }

    function test_payCheck_refusesWhenFundEmpty() public {
        uint256 id = _back(2.56 ether);
        uint256 r1 = _report(id);
        uint256 r2 = _report(id);
        vm.startPrank(author);
        hexus.payCheck(r1, keccak256("a"));
        vm.expectRevert(Hexus.FundEmpty.selector);
        hexus.payCheck(r2, keccak256("b"));
        vm.stopPrank();
    }

    function test_payCheck_refusesEmptyHash() public {
        uint256 id = _back(10 ether);
        uint256 r = _report(id);
        vm.prank(author);
        vm.expectRevert(Hexus.EmptyHash.selector);
        hexus.payCheck(r, bytes32(0));
    }

    function test_payCheck_revertsIfReporterRefusesPayment() public {
        uint256 id = _back(10 ether);
        RejectsPayment bad = new RejectsPayment(hexus);
        uint256 r = bad.report(id);
        vm.prank(author);
        vm.expectRevert(Hexus.TransferFailed.selector);
        hexus.payCheck(r, keccak256("x"));
        // state rolled back: still open, fund intact
        assertEq(uint8(hexus.reports(r).status), uint8(Hexus.ReportStatus.Open));
        assertEq(hexus.posts(id).fund, 10 ether);
    }

    function test_checkNumbers_areGlobalAndSequential() public {
        uint256 id = _back(10 ether);
        uint256 r1 = _report(id);
        uint256 r2 = _report(id);
        vm.startPrank(author);
        hexus.payCheck(r1, keccak256("a"));
        vm.expectEmit(true, true, true, true);
        emit Hexus.CheckPaid(r2, id, reader, 2, keccak256("b"), 2.56 ether);
        hexus.payCheck(r2, keccak256("b"));
        vm.stopPrank();
    }

    function test_fileReport_authorCannotReportOwnPost() public {
        uint256 id = _back(10 ether);
        vm.prank(author);
        vm.expectRevert(Hexus.OwnReport.selector);
        hexus.fileReport(id, keccak256("q"));
    }

    function test_fileReport_unknownPost() public {
        vm.prank(reader);
        vm.expectRevert(Hexus.UnknownPost.selector);
        hexus.fileReport(7, keccak256("q"));
    }

    function test_fileReport_refusesEmptyQuote() public {
        uint256 id = _back(10 ether);
        vm.prank(reader);
        vm.expectRevert(Hexus.EmptyHash.selector);
        hexus.fileReport(id, bytes32(0));
    }

    function test_reject_closesReportWithoutPaying() public {
        uint256 id = _back(10 ether);
        uint256 r = _report(id);
        uint256 before = reader.balance;
        vm.prank(author);
        hexus.rejectReport(r, "not an error");
        assertEq(reader.balance, before);
        assertEq(uint8(hexus.reports(r).status), uint8(Hexus.ReportStatus.Rejected));
        assertEq(hexus.posts(id).openReports, 0);
    }

    function test_reject_onlyAuthor_andOnlyOpen() public {
        uint256 id = _back(10 ether);
        uint256 r = _report(id);
        vm.prank(reader);
        vm.expectRevert(Hexus.NotAuthor.selector);
        hexus.rejectReport(r, "x");
        vm.startPrank(author);
        hexus.rejectReport(r, "x");
        vm.expectRevert(Hexus.ReportNotOpen.selector);
        hexus.payCheck(r, keccak256("x"));
        vm.stopPrank();
    }

    function test_withdraw_lockedWhileReportsOpen() public {
        uint256 id = _back(10 ether);
        uint256 r = _report(id);
        vm.prank(author);
        vm.expectRevert(Hexus.ReportsOpen.selector);
        hexus.withdraw(id, 1 ether);
        vm.prank(author);
        hexus.rejectReport(r, "x");
        uint256 before = author.balance;
        vm.prank(author);
        hexus.withdraw(id, 1 ether);
        assertEq(author.balance - before, 1 ether);
    }

    function test_withdraw_onlyAuthor_andBounded() public {
        uint256 id = _back(10 ether);
        vm.prank(other);
        vm.expectRevert(Hexus.NotAuthor.selector);
        hexus.withdraw(id, 1 ether);
        vm.prank(author);
        vm.expectRevert(Hexus.FundEmpty.selector);
        hexus.withdraw(id, 11 ether);
    }

    function test_recordEdit_onlyAuthor() public {
        uint256 id = _back(10 ether);
        vm.prank(other);
        vm.expectRevert(Hexus.NotAuthor.selector);
        hexus.recordEdit(id, keccak256("x"), "typo");
        vm.expectEmit(true, false, false, true);
        emit Hexus.EditRecorded(id, keccak256("x"), "typo");
        vm.prank(author);
        hexus.recordEdit(id, keccak256("x"), "typo");
    }

    function test_addFund_anyone() public {
        uint256 id = _back(10 ether);
        vm.prank(other);
        hexus.addFund{value: 3 ether}(id);
        assertEq(hexus.posts(id).fund, 13 ether);
    }

    function testFuzz_fundConservation(uint8 nReports, uint8 nPay) public {
        nReports = uint8(bound(nReports, 1, 20));
        nPay = uint8(bound(nPay, 0, nReports));
        uint256 id = _back(60 ether);
        uint256 bal = address(hexus).balance;
        for (uint256 i; i < nReports; i++) _report(id);
        vm.startPrank(author);
        for (uint256 i; i < nPay; i++) hexus.payCheck(i, keccak256(abi.encode(i)));
        vm.stopPrank();
        assertEq(address(hexus).balance, bal - uint256(nPay) * 2.56 ether);
        assertEq(hexus.posts(id).fund, address(hexus).balance);
        assertEq(hexus.posts(id).openReports, nReports - nPay);
    }
}
