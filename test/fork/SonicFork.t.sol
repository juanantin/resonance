// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SonicOracle} from "../../src/sonic/SonicOracle.sol";
import {SonicSwapAdapter} from "../../src/sonic/SonicSwapAdapter.sol";
import {IV3Pool} from "../../src/sonic/V3Legs.sol";
import {BullshotRelay, IBullshotFeeCollector} from "../../src/sonic/BullshotRelay.sol";
import {ISwapAdapter} from "../../src/interfaces/ISwapAdapter.sol";
import {IResonanceOracle} from "../../src/interfaces/IResonanceOracle.sol";
import {IResonancePricing} from "../../src/interfaces/IResonancePricing.sol";
import {IResonanceVault} from "../../src/interfaces/IResonanceVault.sol";
import {ResonancePricing} from "../../src/ResonancePricing.sol";
import {ResonanceNFT} from "../../src/ResonanceNFT.sol";
import {ResonanceVault, IResonanceNFTView, IBullshotCollector, IWETH} from "../../src/ResonanceVault.sol";

interface IBullshotLauncher {
    struct Params {
        string name;
        string symbol;
        uint256 totalSupply;
        address quote;
        uint256 devBuyQuote;
        uint256 minDevBuyTokens;
        bytes32 userSalt;
        uint256 maxLaunchFeeWei;
        address feeRecipient;
    }

    struct Meta {
        string image;
        string banner;
        string description;
        string website;
        string twitter;
        string telegram;
    }

    function launchWithMeta(Params calldata p, Meta calldata m) external payable returns (address token, uint256 tokenId);
    function launchFeeWei() external view returns (uint256);
}

interface IV3Factory {
    function getPool(address, address, uint24) external view returns (address);
}

interface IWS {
    function deposit() external payable;
}

/// Runs the real Sonic oracle, swap adapter, Bullshot relay and a whole city against a copy of
/// live Sonic, with a fresh token launched on Bullshot inside the copy standing in for $RESONANCE.
/// Reward stand-ins with real concentrated-liquidity pools: wS, USDC, WETH, stS, SHADOW.
/// Skipped unless SONIC_RPC is set:
///   SONIC_RPC=https://rpc.soniclabs.com forge test --match-path 'test/fork/*' --rpc-url $SONIC_RPC -vv
contract SonicForkTest is Test {
    IBullshotLauncher constant LAUNCHER = IBullshotLauncher(0xa2E7E9560c144bF935F1DD428dc63e7835082A01);
    IBullshotFeeCollector constant COLLECTOR = IBullshotFeeCollector(0x4FdaeBB368061714478773A6e9107B223f5e868E);
    IV3Factory constant UNI_FACTORY = IV3Factory(0xcb2436774C3e191c85056d248EF4260ce5f27A9D);
    address constant WS = 0x039e2fB66102314Ce7b64Ce5Ce3E5183bc94aD38;
    address constant USDC = 0x29219dd400f2Bf60E5a23d13Be72B486D4038894;
    address constant WETH = 0x50c42dEAcD8Fc9773493ED674b675bE577f2634b;
    address constant STS = 0xE5DA20F15420aD15DE0fa650600aFc998bbE3955;
    address constant SHADOW = 0x3333b97138D4b086720b5aE8A7844b1345a33333;
    // Shadow concentrated-liquidity pools (the deepest against wS / USDC, Dec 2026).
    address constant P_USDC = 0x324963c267C354c7660Ce8CA3F5f167E05649970; // wS/USDC
    address constant P_WETH = 0xB6d9B069F6B96A507243d501d1a23b3fCCFC85d3; // WETH/wS
    address constant P_STS = 0xde861c8Fc9AB78fE00490C5a38813D26e2d09C95; // stS/wS
    address constant P_SHADOW = 0x6807A4ff4c87AbdBAF083232136EfF37e9205f12; // SHADOW/wS

    SonicOracle oracle;
    SonicSwapAdapter adapter;
    BullshotRelay relay;
    address rtest;
    address rtestPool;
    address me = makeAddr("player");
    address launcher = makeAddr("launcher");

    function setUp() public {
        string memory rpc = vm.envOr("SONIC_RPC", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        vm.deal(me, 1_000_000 ether);
        vm.deal(launcher, 10_000 ether);
        // The relay first: a launch must name its fee recipient.
        vm.prank(launcher);
        relay = new BullshotRelay(COLLECTOR, IERC20(WS));
        IBullshotLauncher.Params memory p = IBullshotLauncher.Params(
            "Resonance Test", "RTEST", 1e27, WS, 0, 0, keccak256("rtest"), 1 ether, address(relay)
        );
        IBullshotLauncher.Meta memory m;
        vm.prank(launcher);
        (rtest,) = LAUNCHER.launchWithMeta{value: LAUNCHER.launchFeeWei()}(p, m);
        rtestPool = UNI_FACTORY.getPool(rtest, WS, 10000);
        (address[] memory t, IV3Pool[] memory pl) = legs();
        oracle = new SonicOracle(WS, t, pl, rtest, USDC, 100);
        adapter = new SonicSwapAdapter(WS, t, pl);
    }

    function legs() internal view returns (address[] memory t, IV3Pool[] memory pl) {
        t = new address[](5);
        pl = new IV3Pool[](5);
        (t[0], pl[0]) = (rtest, IV3Pool(rtestPool));
        (t[1], pl[1]) = (USDC, IV3Pool(P_USDC));
        (t[2], pl[2]) = (WETH, IV3Pool(P_WETH));
        (t[3], pl[3]) = (STS, IV3Pool(P_STS));
        (t[4], pl[4]) = (SHADOW, IV3Pool(P_SHADOW));
    }

    function _close(uint256 a, uint256 b, uint256 bps, string memory what) internal pure {
        uint256 d = a > b ? a - b : b - a;
        if (d * 10_000 > b * bps) {
            console2.log(what, a, b);
            revert(what);
        }
    }

    function _buy(address token, uint256 s) internal returns (uint256) {
        vm.prank(me);
        return adapter.swap{value: s}(address(0), token, s, 0, me);
    }

    function test_pricesAreSane() public view {
        uint256 s = oracle.sUsd();
        console2.log("S usd (1e18)", s);
        assertGt(s, 0.001e18);
        assertLt(s, 10e18);
        console2.log("WETH usd", oracle.usdSpot(WETH));
        console2.log("stS usd", oracle.usdSpot(STS));
        console2.log("SHADOW usd", oracle.usdSpot(SHADOW));
        console2.log("USDC usd", oracle.usdSpot(USDC));
        console2.log("RTEST usd", oracle.resonanceUsdSpot());
        _close(oracle.usdSpot(USDC), 1e18, 300, "USDC ~ $1");
        assertGt(oracle.usdSpot(WETH), 500e18);
        console2.log("keep S->SHADOW (pips)", oracle.routeKeepPips(address(0), SHADOW));
    }

    /// Small buys (what Sonic's pools can take) land close to the fee-adjusted reference.
    function test_buysMatchTheReference() public {
        address[4] memory toks = [USDC, WETH, STS, SHADOW];
        uint256 sUsd = oracle.incomeUsd();
        for (uint256 i; i < 4; ++i) {
            uint256 amt = 400 ether; // about $10 of S
            uint256 expect = (amt * sUsd * (10 ** IERC20Meta(toks[i]).decimals())) / (oracle.tokenUsd(toks[i]) * 1e18);
            uint256 g = gasleft();
            uint256 out = _buy(toks[i], amt);
            console2.log("gas", g - gasleft());
            assertEq(IERC20(toks[i]).balanceOf(me), out);
            console2.log("got / expected (bps)", (out * 10_000) / expect);
            _close(out, expect, 200, "fill vs reference");
        }
        // Buying wS is a wrap.
        assertEq(_buy(WS, 1 ether), 1 ether);
    }

    function test_relayOnlyLinksOnce() public {
        vm.expectRevert(BullshotRelay.NotDeployer.selector);
        relay.link(rtest, address(this));
        vm.prank(launcher);
        relay.link(rtest, address(this));
        vm.prank(launcher);
        vm.expectRevert(BullshotRelay.AlreadyLinked.selector);
        relay.link(rtest, me);
    }

    uint256 start;
    ResonancePricing pricing;
    ResonanceNFT nft;
    ResonanceVault vault;

    function _city() internal {
        start = block.timestamp + 10 minutes;
        address admin = makeAddr("admin");
        address ops = makeAddr("ops");
        pricing = new ResonancePricing(
            address(this), IResonanceOracle(address(oracle)), start, 300, 40e18, [uint256(52e18), 68e18, 88e18, 120e18]
        );
        nft = new ResonanceNFT(IERC20(rtest), IResonancePricing(address(pricing)), admin, 5);
        IERC20[] memory toks = new IERC20[](5);
        toks[0] = IERC20(WS);
        toks[1] = IERC20(USDC);
        toks[2] = IERC20(WETH);
        toks[3] = IERC20(STS);
        toks[4] = IERC20(SHADOW);
        ISwapAdapter[] memory routes = new ISwapAdapter[](5);
        for (uint256 i; i < 5; ++i) {
            routes[i] = adapter;
        }
        uint256 sPerUsd = 1e36 / oracle.incomeUsd();
        vault = new ResonanceVault(
            ResonanceVault.Setup({
                owner: admin,
                nft: IResonanceNFTView(address(nft)),
                earlyBirdEnd: start + 6 hours,
                income: IERC20(address(0)),
                collector: IBullshotCollector(address(relay)),
                feeToken: IERC20(rtest),
                oracle: IResonanceOracle(address(oracle)),
                ops: ops,
                weth: IWETH(WS),
                districts: 5,
                cityTokens: [0, 1, 2, 3, 4]
            }),
            toks,
            routes,
            ResonanceVault.BuyParams({
                minOrder: uint128(sPerUsd * 2),
                maxOrder: uint128(sPerUsd * 50),
                minInterval: 10 minutes,
                rejectPause: 6 hours,
                maxDeviationBps: 400
            })
        );
        nft.setVault(IResonanceVault(address(vault)));
        pricing.setNft(address(nft));
        vm.prank(launcher);
        relay.link(rtest, address(vault));

    }

    function test_wholeCity() public {
        _city();
        // Trading: buys pay fees in wS, sells in RTEST.
        uint256 got = _buy(rtest, 200_000 ether);
        vm.startPrank(me);
        IERC20(rtest).approve(address(adapter), type(uint256).max);
        vm.stopPrank();
        uint256 sold = got / 4;
        vm.prank(me);
        adapter.swap(rtest, WS, sold, 0, me);

        vm.warp(start + 1);
        vm.roll(block.number + 1000);
        vm.startPrank(me);
        IERC20(rtest).approve(address(nft), type(uint256).max);
        for (uint8 c; c < 5; ++c) {
            (uint256 burn,) = pricing.quote(c + 1);
            nft.mint(c, c % 3, 0, burn + burn / 10);
        }
        vm.stopPrank();
        (uint256 perHome,) = pricing.quote(6);
        console2.log("RTEST per home", perHome / 1e18);

        uint256 dead0 = IERC20(rtest).balanceOf(0x000000000000000000000000000000000000dEaD);
        uint256 fees = vault.collectCreatorFees();
        console2.log("creator fees collected (S wei)", fees);
        assertGt(fees, 0);
        assertGt(IERC20(rtest).balanceOf(0x000000000000000000000000000000000000dEaD), dead0); // sell-side fees burned
        assertEq(IERC20(WS).balanceOf(address(vault)), 0); // unwrapped

        skip(2 minutes);
        uint256 g = gasleft();
        bool bought = vault.requestBuy{gas: 6_000_000}();
        console2.log("requestBuy gas", g - gasleft());
        assertTrue(bought, "order rejected");
        for (uint256 i; i < 5; ++i) {
            assertGt(vault.totalBought(i), 0);
        }
        vm.warp(start + 6 hours + 11 minutes);
        vault.settle();
        uint256 usd = vault.pendingUsd(3);
        console2.log("home #3 pending usd", usd);
        assertGt(usd, 0);
        uint256 before = IERC20(WETH).balanceOf(me);
        vm.prank(me);
        vault.claim(3); // a district 2 home: earns WETH
        assertGt(IERC20(WETH).balanceOf(me), before);
    }
}

interface IERC20Meta {
    function decimals() external view returns (uint8);
}
