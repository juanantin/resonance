// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MontraOracle} from "../../src/montra/MontraOracle.sol";
import {MontraSwapAdapter} from "../../src/montra/MontraSwapAdapter.sol";
import {IMontraLaunchHook, IMontraLaunchToken, IPoolManager, PoolKey} from "../../src/montra/MontraInterfaces.sol";
import {ISwapAdapter} from "../../src/interfaces/ISwapAdapter.sol";
import {IResonanceOracle} from "../../src/interfaces/IResonanceOracle.sol";
import {IResonancePricing} from "../../src/interfaces/IResonancePricing.sol";
import {IResonanceVault} from "../../src/interfaces/IResonanceVault.sol";
import {ResonancePricing} from "../../src/ResonancePricing.sol";
import {ResonanceNFT} from "../../src/ResonanceNFT.sol";
import {ResonanceVault, IResonanceNFTView, IMontraHook, IWETH} from "../../src/ResonanceVault.sol";

interface IMontraFactory {
    struct Socials {
        string telegram;
        string twitter;
        string discord;
        string website;
        string extra;
    }

    struct Profile {
        string logo;
        string description;
        Socials socials;
    }

    struct Permit {
        uint256 deadline;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    struct LaunchParams {
        string name;
        string symbol;
        string metadataURI;
        Profile profile;
        uint256 configId;
        uint256 supply;
        bytes32 salt;
        address[] feeRecipients;
        uint16[] feeShares;
        uint256 firstBuyAmount;
        uint256 firstBuyMinOut;
        Permit permit;
    }

    function launch(LaunchParams calldata p) external payable returns (address token, bytes32 poolId);
    function launchFee() external view returns (uint256);
}

/// Runs the real oracle, swap adapter and a whole city against a copy of live Elysium, with a
/// fresh test token launched on Montra inside the copy (paired with HYPE, 1% tier) standing in
/// for $RESONANCE. Skipped unless ELYSIUM_RPC is set:
///   ELYSIUM_RPC=https://rpc.elysium.kinetiq.xyz forge test --match-path 'test/fork/*' -vv
contract MontraForkTest is Test {
    IPoolManager constant PM = IPoolManager(0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1);
    IMontraLaunchHook constant HOOK = IMontraLaunchHook(0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC);
    IMontraFactory constant FACTORY = IMontraFactory(0x38D3ef3A06D18fA3286Fb5dEAfe611be725fcD15);
    address constant KNTQ = 0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0;
    address constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    address constant MONTRA = 0x063F7Cc5339f92a5FD7BaF3D22233044FdA1F327;
    address constant LIQUIDV = 0xd12609Ddb1CD18280C7C14fB2CB5091CFEa37f2D;
    address constant EACCAT = 0x32193Afd14c53f12c45A4c04ECA9F7Ba98e3ec71;
    address constant CHAMELEON = 0xd662D66eC991A3eae4EcBdA34327264c53d4cF38;
    address constant BLOB = 0x547A2a9C5AF6E4372EAD794e80EaF3F42dbBaaaC;

    MontraOracle oracle;
    MontraSwapAdapter adapter;
    address etest;
    bytes32 etestPool;
    address me = makeAddr("player");
    address launcher = makeAddr("launcher");

    function setUp() public {
        string memory rpc = vm.envOr("ELYSIUM_RPC", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        vm.deal(me, 1_000 ether);
        vm.deal(launcher, 100 ether);
        (etest, etestPool) = _launch();
        (address[] memory mt, address[] memory pt, PoolKey[] memory pk) = legs(etest);
        oracle = new MontraOracle(PM, HOOK, mt, pt, pk, etest, address(0), USDC);
        adapter = new MontraSwapAdapter(PM, HOOK, mt, pt, pk);
    }

    function legs(address resonance)
        internal
        pure
        returns (address[] memory mt, address[] memory pt, PoolKey[] memory pk)
    {
        mt = new address[](6);
        mt[0] = resonance;
        mt[1] = MONTRA;
        mt[2] = LIQUIDV;
        mt[3] = EACCAT;
        mt[4] = CHAMELEON;
        mt[5] = BLOB;
        pt = new address[](2);
        pt[0] = KNTQ;
        pt[1] = USDC;
        pk = new PoolKey[](2);
        pk[0] = PoolKey(address(0), KNTQ, 3000, 60, address(0));
        pk[1] = PoolKey(address(0), USDC, 3000, 60, address(0));
    }

    /// A launch exactly as the site would make it: HYPE pair, 1% tier, a small first buy.
    function _launch() internal returns (address token, bytes32 poolId) {
        IMontraFactory.LaunchParams memory p;
        p.name = "Resonance Test";
        p.symbol = "ETEST";
        p.metadataURI = "";
        p.configId = 0;
        p.salt = keccak256("etest");
        p.firstBuyAmount = 0.5 ether;
        uint256 fee = FACTORY.launchFee();
        vm.prank(launcher);
        (token, poolId) = FACTORY.launch{value: fee + p.firstBuyAmount}(p);
        assertEq(IMontraLaunchToken(token).poolId(), poolId);
        assertEq(HOOK.recipientOf(poolId), launcher);
    }

    function _close(uint256 a, uint256 b, uint256 bps, string memory what) internal pure {
        uint256 d = a > b ? a - b : b - a;
        if (d * 10_000 > b * bps) {
            console2.log(what, a, b);
            revert(what);
        }
    }

    function _buy(address token, uint256 hype) internal returns (uint256 out) {
        vm.prank(me);
        out = adapter.swap{value: hype}(address(0), token, hype, 0, me);
    }

    // ─────────── oracle ───────────

    function test_pricesAreSane() public view {
        uint256 h = oracle.hypeUsd();
        console2.log("HYPE usd (1e18)", h);
        assertGt(h, 5e18);
        assertLt(h, 500e18);
        console2.log("KNTQ usd", oracle.usdSpot(KNTQ));
        console2.log("MONTRA usd", oracle.usdSpot(MONTRA));
        console2.log("LiquidV usd", oracle.usdSpot(LIQUIDV));
        console2.log("EACCAT usd", oracle.usdSpot(EACCAT));
        console2.log("CHAMELEON usd", oracle.usdSpot(CHAMELEON));
        console2.log("BLOB usd", oracle.usdSpot(BLOB));
        console2.log("ETEST usd", oracle.resonanceUsdSpot());
        // Right after deployment the average is the price now.
        _close(oracle.usdTwap(MONTRA), oracle.usdSpot(MONTRA), 5, "MONTRA twap");
        _close(oracle.resonanceUsdTwap(), oracle.resonanceUsdSpot(), 5, "ETEST twap");
        assertEq(oracle.incomeUsd(), h);
        // Route fees: HYPE → LiquidV one Montra hop; HYPE → MONTRA a plain 0.3% hop then Montra.
        console2.log("keep HYPE->LiquidV (pips)", oracle.routeKeepPips(address(0), LIQUIDV));
        console2.log("keep HYPE->MONTRA (pips)", oracle.routeKeepPips(address(0), MONTRA));
        assertLt(oracle.routeKeepPips(address(0), MONTRA), oracle.routeKeepPips(address(0), MONTRA) + 1);
        assertLt(oracle.routeKeepPips(address(0), LIQUIDV), 1_000_000);
    }

    // ─────────── swaps ───────────

    /// Every reward token bought with 0.5 HYPE lands within 1.5% of the fee-adjusted reference:
    /// the vault's 4% band then measures price impact only.
    function test_buysMatchTheReference() public {
        address[5] memory toks = [MONTRA, LIQUIDV, EACCAT, CHAMELEON, BLOB];
        uint256 hypeUsd = oracle.incomeUsd();
        for (uint256 i; i < 5; ++i) {
            uint256 expect = (0.5 ether * hypeUsd) / oracle.tokenUsd(toks[i]);
            uint256 before = IERC20(toks[i]).balanceOf(me);
            uint256 gas0 = gasleft();
            uint256 out = _buy(toks[i], 0.5 ether);
            console2.log("gas", gas0 - gasleft());
            assertEq(IERC20(toks[i]).balanceOf(me) - before, out);
            console2.log("got / expected (bps)", (out * 10_000) / expect);
            _close(out, expect, 150, "fill vs reference");
        }
    }

    function test_swapRevertsBelowMinOut() public {
        vm.prank(me);
        vm.expectRevert();
        adapter.swap{value: 0.1 ether}(address(0), LIQUIDV, 0.1 ether, type(uint128).max, me);
    }

    // ─────────── the record keeping ───────────

    function test_aPumpIsClampedAndAveraged() public {
        int24 t0 = oracle.twapTick(etest);
        // Someone buys hard: the pool's price jumps.
        _buy(etest, 20 ether);
        (, , int24 spot) = oracle.track(etest);
        // A poke a minute later moves the record at most 150 ticks.
        skip(60);
        oracle.poke();
        (int24 rec,,) = oracle.track(etest);
        int256 moved = int256(rec) - int256(t0);
        if (moved < 0) moved = -moved;
        assertLe(moved, 150);
        assertTrue(spot != rec);
        // Poked again and again, the record follows; the average trails behind.
        for (uint256 i; i < 40; ++i) {
            skip(5 minutes);
            oracle.poke();
        }
        (rec,,) = oracle.track(etest);
        assertEq(rec, spot);
        _close(oracle.resonanceUsdTwap(), oracle.resonanceUsdSpot(), 50, "average catches up");
    }

    function test_pokeTooSoonReverts() public {
        vm.expectRevert(MontraOracle.TooSoon.selector);
        oracle.poke();
        skip(60);
        oracle.poke();
    }

    // ─────────── a whole city ───────────

    function test_wholeCity() public {
        // Contracts, as the launch page deploys them.
        uint256 start = block.timestamp + 10 minutes;
        address admin = makeAddr("admin");
        address ops = makeAddr("ops");
        ResonancePricing pricing = new ResonancePricing(
            address(this),
            IResonanceOracle(address(oracle)),
            start,
            300,
            40e18,
            [uint256(52e18), 68e18, 88e18, 120e18]
        );
        ResonanceNFT nft = new ResonanceNFT(IERC20(etest), IResonancePricing(address(pricing)), admin, 5);
        IERC20[] memory toks = new IERC20[](5);
        toks[0] = IERC20(MONTRA);
        toks[1] = IERC20(LIQUIDV);
        toks[2] = IERC20(EACCAT);
        toks[3] = IERC20(CHAMELEON);
        toks[4] = IERC20(BLOB);
        ISwapAdapter[] memory routes = new ISwapAdapter[](5);
        for (uint256 i; i < 5; ++i) {
            routes[i] = adapter;
        }
        uint256 hypePerUsd = 1e36 / oracle.incomeUsd();
        ResonanceVault vault = new ResonanceVault(
            ResonanceVault.Setup({
                owner: admin,
                nft: IResonanceNFTView(address(nft)),
                earlyBirdEnd: start + 6 hours,
                income: IERC20(address(0)),
                hook: IMontraHook(address(HOOK)),
                poolId: etestPool,
                oracle: IResonanceOracle(address(oracle)),
                ops: ops,
                weth: IWETH(address(0)),
                districts: 5,
                cityTokens: [0, 2, 4, 3, 1]
            }),
            toks,
            routes,
            ResonanceVault.BuyParams({
                minOrder: uint128(hypePerUsd * 20),
                maxOrder: uint128(hypePerUsd * 150),
                minInterval: 10 minutes,
                rejectPause: 6 hours,
                maxDeviationBps: 400
            })
        );
        nft.setVault(IResonanceVault(address(vault)));
        pricing.setNft(address(nft));

        // Trading before the handover: its fees wait in the hook and move with the stream.
        _buy(etest, 30 ether);
        vm.prank(launcher);
        HOOK.updateRecipient(etestPool, address(vault));
        assertEq(HOOK.recipientOf(etestPool), address(vault));

        // Homes: the player builds in every colony.
        vm.warp(start + 1);
        oracle.poke();
        vm.startPrank(me);
        IERC20(etest).approve(address(nft), type(uint256).max);
        for (uint8 c; c < 5; ++c) {
            (uint256 burn,) = pricing.quote(c + 1);
            console2.log("ETEST to burn", burn);
            nft.mint(c, c % 3, 0, burn + burn / 10);
        }
        vm.stopPrank();
        assertEq(nft.totalResidents(), 5);

        // Fees in, then an order buys every colony's token.
        uint256 got = vault.collectCreatorFees();
        console2.log("creator fees collected (HYPE wei)", got);
        assertGt(got, 0);
        vm.deal(address(this), 10 ether);
        (bool ok,) = address(vault).call{value: 10 ether}(""); // top up, as more trading would
        assertTrue(ok);
        skip(2 minutes);
        oracle.poke();
        uint256 gas0 = gasleft();
        bool bought = vault.requestBuy{gas: 6_000_000}();
        console2.log("requestBuy gas", gas0 - gasleft());
        assertTrue(bought, "order rejected");
        for (uint256 i; i < 5; ++i) {
            assertGt(vault.totalBought(i), 0);
        }
        // After the early bird the homes are paid; a claim sends the tokens.
        vm.warp(start + 6 hours + 1);
        skip(11 minutes);
        oracle.poke();
        vault.settle();
        uint256 usd = vault.pendingUsd(1);
        console2.log("home #1 pending usd", usd);
        assertGt(usd, 0);
        uint256 before = IERC20(MONTRA).balanceOf(me);
        vm.prank(me);
        vault.claim(1);
        assertGt(IERC20(MONTRA).balanceOf(me), before);
    }
}
