// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BaseTest} from "./Base.t.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ResonanceNFT} from "../src/ResonanceNFT.sol";
import {ResonancePricing} from "../src/ResonancePricing.sol";
import {IResonancePricing} from "../src/interfaces/IResonancePricing.sol";
import {IResonanceVault} from "../src/interfaces/IResonanceVault.sol";

contract ResonanceNFTTest is BaseTest {
    function setUp() public override {
        super.setUp();
        vm.warp(START);
    }

    function test_metadataAndMayor() public view {
        assertEq(nft.name(), "RESONANCE");
        assertEq(nft.symbol(), "TOWER");
        assertEq(nft.ownerOf(0), mayor);
        assertEq(nft.totalResidents(), 0);
        assertEq(nft.totalSupply(), 1);
        // No royalties (ERC-2981 not supported).
        assertFalse(nft.supportsInterface(0x2a55205a));
        assertTrue(nft.supportsInterface(0x780e9d63)); // enumerable
    }

    function test_mintSequentialAndBurnsToDead() public {
        uint256 dead0 = resonance.balanceOf(nft.DEAD());
        uint256 a = build(alice, 0);
        uint256 b = build(bob, 1);
        assertEq(a, 1);
        assertEq(b, 2);
        assertEq(nft.ownerOf(1), alice);
        assertEq(nft.totalResidents(), 2);
        // Early bird: $40 at $0.001 = 40,000 tokens each, sent to the dead address.
        assertEq(resonance.balanceOf(nft.DEAD()) - dead0, 80_000e18);
        assertEq(nft.totalBurned(), 80_000e18);
    }

    function test_plotsNearestFirstPerDistrict() public {
        build(alice, 1); // id 1, Heliopolis plot 0
        build(alice, 0); // id 2, Thalassa plot 0
        build(alice, 1); // id 3, Heliopolis plot 1
        build(alice, 1); // id 4, Heliopolis plot 2
        assertEq(nft.buildingOf(1).plot, 0);
        assertEq(nft.buildingOf(2).plot, 0);
        assertEq(nft.buildingOf(3).plot, 1);
        assertEq(nft.buildingOf(4).plot, 2);
        assertEq(nft.districtCount(1), 3);
        assertEq(nft.buildingOf(4).district, 1);
    }

    function test_districtAndStylePermanentAndValidated() public {
        uint256 id = build(alice, 1, 2, 0);
        ResonanceNFT.Building memory b = nft.buildingOf(id);
        assertEq(b.district, 1);
        assertEq(b.style, 2);
        assertTrue(b.earlyBird);
        resonance.mint(alice, 1e24);
        vm.startPrank(alice);
        resonance.approve(address(nft), type(uint256).max);
        vm.expectRevert(ResonanceNFT.BadDistrict.selector);
        nft.mint(5, 0, 0, type(uint256).max); // cities are 0 Thalassa .. 4 Neapolis
        vm.expectRevert(ResonanceNFT.BadStyle.selector);
        nft.mint(0, 3, 0, type(uint256).max);
        vm.stopPrank();
    }

    function test_maxPriceGuard() public {
        resonance.mint(alice, 1e24);
        vm.startPrank(alice);
        resonance.approve(address(nft), type(uint256).max);
        vm.expectRevert(abi.encodeWithSelector(ResonanceNFT.PriceAboveMax.selector, 40_000e18, 39_999e18));
        nft.mint(0, 0, 0, 39_999e18);
        nft.mint(0, 0, 0, 40_000e18);
        vm.stopPrank();
    }

    function test_notStarted() public {
        vm.warp(START - 1);
        resonance.mint(alice, 1e24);
        vm.startPrank(alice);
        resonance.approve(address(nft), type(uint256).max);
        vm.expectRevert(ResonancePricing.NotStarted.selector);
        nft.mint(0, 0, 0, type(uint256).max);
        vm.stopPrank();
    }

    function test_invitesCosmetic() public {
        uint256 a = build(alice, 0);
        uint256 b = build(bob, 1, 0, a);
        assertEq(nft.buildingOf(a).invites, 1);
        assertEq(nft.buildingOf(b).inviter, a);
        // Self-invite and future/unknown inviters are ignored, not reverted.
        build(alice, 1, 0, a);
        build(carol, 1, 0, 999);
        assertEq(nft.buildingOf(a).invites, 1);
        // Inviting gives nothing financial: no balance changes for the inviter.
        assertEq(resonance.balanceOf(alice), 2 * 1_000_000e18 - 80_000e18);
    }

    function test_transferable() public {
        uint256 a = build(alice, 0);
        vm.prank(alice);
        nft.transferFrom(alice, bob, a);
        assertEq(nft.ownerOf(a), bob);
        assertEq(nft.tokenOfOwnerByIndex(bob, 0), a);
    }

    function test_tokenURI() public {
        uint256 a = build(alice, 1, 1, 0);
        string memory uri = nft.tokenURI(a);
        assertEq(_prefix(uri, 29), "data:application/json;base64,");
        nft.tokenURI(0); // Mayor renders too
        vm.expectRevert();
        nft.tokenURI(99);
    }

    function test_setVaultOnlyOnceByDeployer() public {
        vm.expectRevert(ResonanceNFT.VaultAlreadySet.selector);
        nft.setVault(IResonanceVault(address(1)));
        ResonanceNFT n2 = new ResonanceNFT(IERC20(address(resonance)), IResonancePricing(address(pricing)), mayor, 4);
        vm.prank(alice);
        vm.expectRevert(ResonanceNFT.NotDeployer.selector);
        n2.setVault(IResonanceVault(address(1)));
    }

    function test_districtCountBounds() public {
        assertEq(nft.districts(), 5);
        vm.expectRevert(ResonanceNFT.BadConfig.selector);
        new ResonanceNFT(IERC20(address(resonance)), IResonancePricing(address(pricing)), mayor, 0);
        vm.expectRevert(ResonanceNFT.BadConfig.selector);
        new ResonanceNFT(IERC20(address(resonance)), IResonancePricing(address(pricing)), mayor, 6);
    }

    function test_mintRequiresVault() public {
        ResonanceNFT n2 = new ResonanceNFT(IERC20(address(resonance)), IResonancePricing(address(pricing)), mayor, 4);
        vm.expectRevert(ResonanceNFT.VaultNotSet.selector);
        n2.mint(0, 0, 0, 1);
    }

    function test_cityLocksAt3000() public {
        // Early bird: 300 sold out, then building pauses until the 6h window ends.
        buildMany(alice, 0, 300);
        resonance.mint(bob, 1e24);
        vm.startPrank(bob);
        resonance.approve(address(nft), type(uint256).max);
        vm.expectRevert(ResonancePricing.EarlyBirdSoldOut.selector);
        nft.mint(0, 0, 0, type(uint256).max);
        vm.stopPrank();

        goPublic();
        buildMany(alice, 1, 1500);
        buildMany(alice, 0, 1200);
        assertEq(nft.totalResidents(), 3000);
        assertTrue(nft.isLocked());
        vm.startPrank(bob);
        vm.expectRevert(ResonanceNFT.CityLocked.selector);
        nft.mint(0, 0, 0, type(uint256).max);
        vm.stopPrank();
        assertEq(vault.residents(), 3000);
    }

    function _prefix(string memory s, uint256 n) internal pure returns (string memory) {
        bytes memory b = bytes(s);
        bytes memory out = new bytes(n);
        for (uint256 i; i < n; ++i) {
            out[i] = b[i];
        }
        return string(out);
    }
}

contract ResonanceNFTArtLinksTest is BaseTest {
    function setUp() public override {
        super.setUp();
        vm.warp(START);
    }

    function test_setArtOnceByDeployerOnly() public {
        vm.prank(alice);
        vm.expectRevert(ResonanceNFT.NotDeployer.selector);
        nft.setArt("ipfs://art/", "ipfs://viewer/index.html");
        vm.expectRevert(ResonanceNFT.BadConfig.selector);
        nft.setArt("", "");
        nft.setArt("ipfs://art/", "ipfs://viewer/index.html");
        assertEq(nft.artBase(), "ipfs://art/");
        vm.expectRevert(ResonanceNFT.ArtAlreadySet.selector);
        nft.setArt("ipfs://other/", "");
    }

    function test_artKeyFollowsColonyStyleAndLevel() public {
        uint256 id = build(alice, 1, 2, 0); // an Echo dome
        assertEq(nft.artKey(id), "echo-dome-s");
        assertEq(nft.artKey(0), "core");
        // the URI still decodes to a data URL either way
        assertGt(bytes(nft.tokenURI(id)).length, 1000);
        nft.setArt("ipfs://art/", "ipfs://viewer/index.html");
        assertGt(bytes(nft.tokenURI(id)).length, 1000);
    }
}

/// A wallet with code but no NFT receiver hook (like many EIP-7702 smart accounts).
contract PlainContractWallet {
    function build(ResonanceNFT nft, IERC20 token, uint8 district) external returns (uint256) {
        token.approve(address(nft), type(uint256).max);
        return nft.mint(district, 0, 0, type(uint256).max);
    }
}

contract ResonanceNFTContractWalletTest is BaseTest {
    function setUp() public override {
        super.setUp();
        goPublic();
    }

    function test_contractWalletWithoutReceiverCanBuild() public {
        PlainContractWallet w = new PlainContractWallet();
        resonance.mint(address(w), 1e30);
        uint256 id = w.build(nft, IERC20(address(resonance)), 2);
        assertEq(nft.ownerOf(id), address(w));
    }
}
