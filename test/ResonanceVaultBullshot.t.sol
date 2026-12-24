// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BaseTest} from "./Base.t.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ResonanceVault, IResonanceNFTView, IBullshotCollector, IWETH} from "../src/ResonanceVault.sol";
import {IResonanceOracle} from "../src/interfaces/IResonanceOracle.sol";
import {MockBullshotCollector, MockWETH} from "./mocks/MockBullshot.sol";

/// Bullshot on Sonic: creator fees collected from Bullshot's fee collector (wS unwrapped to S,
/// $RESONANCE burned), native S income, gas rebates (FeeM) counted as tax.
contract ResonanceVaultBullshotTest is BaseTest {
    MockWETH internal ws;
    MockBullshotCollector internal collector;
    address internal constant DEAD = 0x000000000000000000000000000000000000dEaD;

    function setUp() public override {
        super.setUp();
        goPublic();
        ws = new MockWETH();
        collector = new MockBullshotCollector(IERC20(address(ws)));
    }

    function _nativeVault() internal returns (ResonanceVault v) {
        v = new ResonanceVault(
            ResonanceVault.Setup({
                owner: admin,
                nft: IResonanceNFTView(address(nft)),
                earlyBirdEnd: START + 6 hours,
                income: IERC20(address(0)), // native S
                collector: IBullshotCollector(address(collector)),
                feeToken: IERC20(address(resonance)),
                oracle: IResonanceOracle(address(oracle)),
                ops: opsSafe,
                weth: IWETH(address(ws)),
                districts: N_CITIES,
                cityTokens: cityTokens()
            }),
            allTokens(),
            allRoutes(),
            defaultParams()
        );
        collector.setRecipient(address(resonance), address(v));
    }

    /// Book `s` of S (as wS) and `t` of $RESONANCE as creator fees.
    function _trade(uint256 s, uint256 t) internal {
        vm.deal(address(this), s);
        ws.deposit{value: s}();
        ws.transfer(address(collector), s);
        collector.book(address(resonance), s, t);
    }

    function test_collectUnwrapsWsAndBurnsTokenFees() public {
        ResonanceVault v = _nativeVault();
        _trade(1 ether, 5_000e18);
        uint256 deadBefore = resonance.balanceOf(DEAD);
        vm.prank(carol); // anyone can trigger it
        assertEq(v.collectCreatorFees(), 1 ether);
        assertEq(address(v).balance, 1 ether); // unwrapped to native S
        assertEq(ws.balanceOf(address(v)), 0);
        assertEq(v.totalTax(), 1 ether);
        assertEq(v.residentsFunds(), 0.7 ether);
        assertEq(resonance.balanceOf(DEAD) - deadBefore, 5_000e18); // token-side fees burned
        assertEq(resonance.balanceOf(address(v)), 0);
        assertEq(v.collectCreatorFees(), 0); // nothing left
    }

    function test_nativeIncomeEndToEnd() public {
        ResonanceVault v = _nativeVault();
        _trade(1 ether, 0);
        v.collectCreatorFees();
        vm.prank(address(nft));
        v.onMint(1, THALASSA, false);
        assertTrue(v.requestBuy());
        assertEq(address(v).balance, 0.4 ether); // 0.6 spent; 0.1 residents + 0.15 street + 0.15 ops left
        assertEq(v.pending(1, LIQUIDV_IDX), fill(LIQUIDV_IDX, 0.6 ether));
    }

    function test_gasRebatesSentToTheVaultAreTax() public {
        ResonanceVault v = _nativeVault();
        vm.deal(address(this), 2 ether);
        (bool ok,) = address(v).call{value: 2 ether}(""); // e.g. Sonic's FeeM payout
        assertTrue(ok);
        v.settle();
        assertEq(v.totalTax(), 2 ether);
        assertEq(v.opsFunds(), 0.3 ether);
    }

    function test_collectWithoutCollectorReverts() public {
        vm.expectRevert(ResonanceVault.BadConfig.selector);
        vault.collectCreatorFees();
    }

    function test_feeTokenCannotBeARewardOrTheIncome() public {
        vm.expectRevert(ResonanceVault.BadConfig.selector);
        new ResonanceVault(
            ResonanceVault.Setup({
                owner: admin,
                nft: IResonanceNFTView(address(nft)),
                earlyBirdEnd: START + 6 hours,
                income: IERC20(address(0)),
                collector: IBullshotCollector(address(collector)),
                feeToken: allTokens()[0], // a reward token: collecting would burn rewards
                oracle: IResonanceOracle(address(oracle)),
                ops: opsSafe,
                weth: IWETH(address(ws)),
                districts: N_CITIES,
                cityTokens: cityTokens()
            }),
            allTokens(),
            allRoutes(),
            defaultParams()
        );
    }

    function test_opsPaidInIncome() public {
        payTax(1 ether);
        vm.prank(bob);
        vault.payOps();
        assertEq(hype.balanceOf(opsSafe), 0.15 ether);
    }

    function test_swapAllowanceIsExactAndReset() public {
        build(alice, THALASSA);
        payTax(1 ether);
        adapter.setTakeMore(true); // tries to pull 1 wei more than approved: the fill fails
        assertFalse(vault.requestBuy());
        assertEq(vault.residentsFunds() + vault.streetFunds(), 0.85 ether);
        assertEq(hype.allowance(address(vault), address(adapter)), 0);
        vm.warp(block.timestamp + 6 hours);
        adapter.setTakeMore(false);
        assertTrue(vault.requestBuy());
        assertEq(hype.allowance(address(vault), address(adapter)), 0);
    }
}
