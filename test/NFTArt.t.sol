// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ResonanceNFT} from "../src/ResonanceNFT.sol";
import {IResonancePricing} from "../src/interfaces/IResonancePricing.sol";

/// Exposes the image renderer so every colony / style / height can be checked (and previewed).
contract ArtHarness is ResonanceNFT {
    constructor() ResonanceNFT(IERC20(address(1)), IResonancePricing(address(2)), address(3), 5) {}

    function art(uint256 id, uint8 colony, uint8 style, uint256 level, uint32 invites, bool earlyBird)
        external
        pure
        returns (string memory)
    {
        Building memory b;
        b.district = colony;
        b.style = style;
        b.invites = invites;
        b.earlyBird = earlyBird;
        return _svg(id, b, level, id == 0);
    }

    function json(uint256 id) external view returns (string memory) {
        _requireOwned(id);
        return _json(id);
    }
}

contract NFTArtTest is Test {
    ArtHarness h;

    function setUp() public {
        h = new ArtHarness();
    }

    /// Every colony × style renders at the shortest and the tallest drawn heights (and beyond).
    function test_allCombinationsRender() public {
        bool write = vm.envOr("ART", false);
        for (uint8 c; c < 5; ++c) {
            for (uint8 s; s < 3; ++s) {
                for (uint256 k; k < 3; ++k) {
                    uint256 level = k == 0 ? 1 : (k == 1 ? 6 : 40);
                    string memory svg = h.art(100 + c * 10 + s, c, s, level, uint32(k * 3), k == 0);
                    assertGt(bytes(svg).length, 1000);
                    if (write) {
                        vm.writeFile(
                            string.concat("art/c", vm.toString(c), "-s", vm.toString(s), "-l", vm.toString(level), ".svg"), svg
                        );
                    }
                }
            }
        }
        string memory hall = h.art(0, 0, 0, 1, 0, false);
        if (write) vm.writeFile("art/archon.svg", hall);
    }
}

/// The metadata with and without the painted art links.
contract NFTMetadataTest is Test {
    function test_jsonUsesPaintingThenFallsBack() public {
        ArtHarness h = new ArtHarness();
        string memory before = h.json(0);
        assertTrue(_has(before, '"image":"data:image/svg+xml;base64,'));
        assertFalse(_has(before, "animation_url"));
        h.setArt("ipfs://CID/", "ipfs://VIEW/index.html");
        string memory after_ = h.json(0);
        assertTrue(_has(after_, '"image":"ipfs://CID/akro.png"'));
        assertTrue(_has(after_, '"animation_url":"ipfs://VIEW/index.html?id=0&k=akro&l=1&i=0&e=0"'));
        assertTrue(_has(after_, '"image_onchain":"data:image/svg+xml;base64,'));
    }

    function _has(string memory s, string memory sub) internal pure returns (bool) {
        bytes memory a = bytes(s);
        bytes memory b = bytes(sub);
        if (b.length > a.length) return false;
        for (uint256 i; i <= a.length - b.length; ++i) {
            bool ok = true;
            for (uint256 j; j < b.length && ok; ++j) ok = a[i + j] == b[j];
            if (ok) return true;
        }
        return false;
    }
}
