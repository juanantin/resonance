// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721Enumerable} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {IResonancePricing} from "./interfaces/IResonancePricing.sol";
import {IResonanceVault} from "./interfaces/IResonanceVault.sol";

/// @title ResonanceNFT ("RESONANCE" / TOWER)
/// @notice One NFT per tower. 3,000 towers plus the Core #0 at the centre of the city.
///         Build by burning $RESONANCE: choose a colony (0-4) and a style (0-2), both permanent.
///         Numbers are sequential city-wide; within a district, plots are handed out from the
///         centre outwards (plot 0 is nearest the Mayor). Buildings are freely transferable and
///         their unclaimed rewards and height travel with them (kept by the vault per building).
///         Inviter numbers are cosmetic only (lanterns); no profit share.
/// @dev    Not upgradeable, no owner powers, no royalties.
contract ResonanceNFT is ERC721Enumerable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using Strings for uint256;

    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant MAX_BUILDINGS = 3000;
    /// Number of districts, fixed at deploy. RESONANCE: 0 Velocity, 1 Echo, 2 Harmonic, 3 Pulse, 4 Frequency.
    /// Every city earns the same reward tokens; the city sets the plot and the street race.
    uint8 public immutable districts;
    uint8 public constant STYLES = 3;
    uint256 public constant MAYOR_ID = 0;

    IERC20 public immutable resonance;
    IResonancePricing public immutable pricing;
    address private immutable deployer;
    IResonanceVault public vault;
    /// The painted art (folder of PNGs, e.g. ipfs://CID/) and the animated viewer page
    /// (e.g. ipfs://CID/viewer.html). Set once by the deployer after the upload, then frozen.
    /// Until set, every NFT shows the on-chain drawing.
    string public artBase;
    string public viewerBase;

    struct Building {
        uint8 district;
        uint8 style;
        bool earlyBird;
        uint16 plot; // order within its district, 0 = nearest the centre
        uint32 invites;
        uint32 inviter; // 0 = none
        uint64 builtAt;
    }

    mapping(uint256 => Building) internal _buildings;
    /// Residential buildings minted (excludes the Mayor). The next id is totalResidents + 1.
    uint256 public totalResidents;
    uint256[5] public districtCount;
    uint256 public totalBurned;

    event VaultSet(address vault);
    event ArtSet(string artBase, string viewerBase);
    event Built(
        uint256 indexed id,
        address indexed owner,
        uint8 district,
        uint8 style,
        uint16 plot,
        uint256 tokensBurned,
        uint256 usd
    );
    event Invited(uint256 indexed inviterId, uint256 indexed newId, uint32 totalInvites);

    error CityLocked();
    error BadDistrict();
    error BadStyle();
    error PriceAboveMax(uint256 price, uint256 maxPrice);
    error VaultNotSet();
    error NotDeployer();
    error VaultAlreadySet();
    error BadConfig();
    error ArtAlreadySet();

    constructor(IERC20 resonance_, IResonancePricing pricing_, address mayorOwner, uint8 districts_)
        ERC721("RESONANCE", "TOWER")
    {
        if (address(resonance_) == address(0) || address(pricing_) == address(0) || mayorOwner == address(0)) {
            revert BadConfig();
        }
        if (districts_ == 0 || districts_ > 5) revert BadConfig();
        districts = districts_;
        resonance = resonance_;
        pricing = pricing_;
        deployer = msg.sender;
        _buildings[MAYOR_ID].builtAt = uint64(block.timestamp);
        _mint(mayorOwner, MAYOR_ID);
    }

    /// @notice One-time link to the vault (the vault needs this contract's address and vice versa).
    function setVault(IResonanceVault vault_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (address(vault) != address(0)) revert VaultAlreadySet();
        if (address(vault_) == address(0)) revert BadConfig();
        vault = vault_;
        emit VaultSet(address(vault_));
    }

    /// @notice One-time link to the painted art and its viewer (both permanent IPFS folders).
    function setArt(string calldata artBase_, string calldata viewerBase_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (bytes(artBase).length != 0) revert ArtAlreadySet();
        if (bytes(artBase_).length == 0) revert BadConfig();
        artBase = artBase_;
        viewerBase = viewerBase_;
        emit ArtSet(artBase_, viewerBase_);
    }

    // ─────────────────────────── Build ───────────────────────────

    /// @param district  0 Velocity, 1 Echo, 2 Harmonic, 3 Pulse, 4 Frequency
    /// @param style     0 villa, 1 tower, 2 temple
    /// @param inviter   inviting building number, 0 for none (cosmetic only)
    /// @param maxPrice  most $RESONANCE the builder accepts to burn
    function mint(uint8 district, uint8 style, uint256 inviter, uint256 maxPrice)
        external
        nonReentrant
        returns (uint256 id)
    {
        if (address(vault) == address(0)) revert VaultNotSet();
        if (totalResidents >= MAX_BUILDINGS) revert CityLocked();
        if (district >= districts) revert BadDistrict();
        if (style >= STYLES) revert BadStyle();

        id = totalResidents + 1;
        bool earlyBird = pricing.isEarlyBird();
        (uint256 tokens, uint256 usd) = pricing.quoteAndUpdate(id);
        if (tokens > maxPrice) revert PriceAboveMax(tokens, maxPrice);

        totalResidents = id;
        uint16 plot = uint16(districtCount[district]++);
        totalBurned += tokens;

        Building storage b = _buildings[id];
        b.district = district;
        b.style = style;
        b.earlyBird = earlyBird;
        b.plot = plot;
        b.builtAt = uint64(block.timestamp);

        if (inviter != 0 && inviter < id && _ownerOf(inviter) != msg.sender) {
            b.inviter = uint32(inviter);
            uint32 n = ++_buildings[inviter].invites;
            emit Invited(inviter, id, n);
        }

        // Settles the week first, then registers the building for rewards and the street race.
        vault.onMint(id, district, earlyBird);

        resonance.safeTransferFrom(msg.sender, DEAD, tokens);
        // A plain mint: the builder is the caller, and smart-account wallets (e.g. EIP-7702
        // delegations) without an NFT receiver hook must still be able to build.
        _mint(msg.sender, id);
        emit Built(id, msg.sender, district, style, plot, tokens, usd);
    }

    // ─────────────────────────── Views ───────────────────────────

    function buildingOf(uint256 id) external view returns (Building memory) {
        _requireOwned(id);
        return _buildings[id];
    }

    function districtOf(uint256 id) external view returns (uint8) {
        _requireOwned(id);
        return _buildings[id].district;
    }

    function exists(uint256 id) external view returns (bool) {
        return _ownerOf(id) != address(0);
    }

    function isLocked() external view returns (bool) {
        return totalResidents >= MAX_BUILDINGS;
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return string.concat("data:application/json;base64,", Base64.encode(bytes(_json(id))));
    }

    /// The art key of a tower: district-style-size (size by level: compact to 2, grand from 3).
    function artKey(uint256 id) public view returns (string memory) {
        _requireOwned(id);
        if (id == MAYOR_ID) return "core";
        Building memory b = _buildings[id];
        uint256 level = address(vault) == address(0) ? 1 : vault.levelOf(id);
        return string.concat(_colonyKey(b.district), "-", _styleKey(b.style), level <= 2 ? "-s" : "-l");
    }

    function _json(uint256 id) internal view returns (string memory) {
        Building memory b = _buildings[id];
        bool archon = id == MAYOR_ID;
        uint256 level = archon || address(vault) == address(0) ? 1 : vault.levelOf(id);
        string memory onchain = string.concat("data:image/svg+xml;base64,", Base64.encode(bytes(_svg(id, b, level, archon))));
        bool painted = bytes(artBase).length != 0;
        return string.concat(
            '{"name":"',
            archon ? "The Core" : string.concat("RESONANCE Tower #", id.toString()),
            '","description":"A tower in RESONANCE, a city on Sonic launched on Bullshot. It earns its district\'s token from every supply run and grows a floor with every level.","image":"',
            painted ? string.concat(artBase, artKey(id), ".png") : onchain,
            '","image_onchain":"',
            onchain,
            bytes(viewerBase).length != 0 ? _animation(id, level, b) : "",
            '","attributes":',
            _attrs(b, level, archon),
            "}"
        );
    }

    function _animation(uint256 id, uint256 level, Building memory b) internal view returns (string memory) {
        return string.concat(
            '","animation_url":"',
            viewerBase,
            "?id=",
            id.toString(),
            "&k=",
            artKey(id),
            "&l=",
            level.toString(),
            "&i=",
            uint256(b.invites).toString(),
            b.earlyBird ? "&e=1" : "&e=0"
        );
    }

    function _attrs(Building memory b, uint256 level, bool archon) internal pure returns (string memory) {
        return string.concat(
            '[{"trait_type":"District","value":"',
            archon ? "The Core" : _colonyName(b.district),
            '"},{"trait_type":"Style","value":"',
            archon ? "Core" : _styleName(b.style),
            '"},{"trait_type":"Level","display_type":"number","value":',
            level.toString(),
            '},{"trait_type":"Invites","display_type":"number","value":',
            uint256(b.invites).toString(),
            '},{"trait_type":"Plot","display_type":"number","value":',
            uint256(b.plot).toString(),
            '},{"trait_type":"Early bird","value":"',
            b.earlyBird ? "yes" : "no",
            '"}]'
        );
    }

    function _colonyKey(uint8 d) internal pure returns (string memory) {
        if (d == 0) return "velocity";
        if (d == 1) return "echo";
        if (d == 2) return "harmonic";
        if (d == 3) return "pulse";
        return "frequency";
    }

    function _styleKey(uint8 st) internal pure returns (string memory) {
        if (st == 0) return "spire";
        if (st == 1) return "stack";
        return "dome";
    }

    // ─────────────────────────── Internals ───────────────────────────

    function supportsInterface(bytes4 interfaceId) public view override(ERC721Enumerable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    // ─────────────────────────── Image ───────────────────────────
    // The tower at night: a dark sky with stars and a horizon glow, the city's sound-wave ring
    // roads glowing on the ground, and the tower in dark glass with window bands in its
    // district's colour, one floor per level (up to 14 drawn), crowned by its style (a spire
    // with an antenna light, a stacked block, or a glass dome). Orange beacons for invites.

    string private constant TOP = "#e9eef8";
    string private constant LEFT = "#141b2e";
    string private constant RIGHT = "#1d2640";

    function _svg(uint256 id, Building memory b, uint256 level, bool archon) internal pure returns (string memory) {
        string memory accent = archon ? "#ffb36b" : _accent(b.district);
        uint256 style = archon ? 0 : b.style;
        uint256 floors = archon ? 14 : (level > 12 ? 14 : level + 2);
        return string.concat(_backdrop(accent), _tower(style, floors, accent, b.invites), _frame(id, b, level, archon));
    }

    function _backdrop(string memory accent) internal pure returns (string memory) {
        return string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs>',
            '<radialGradient id="s" cx=".5" cy=".3" r=".85"><stop offset="0" stop-color="#16203a"/><stop offset="1" stop-color="#05070d"/></radialGradient></defs>',
            '<rect width="400" height="400" fill="url(#s)"/>',
            '<g fill="#cfe3ff"><circle cx="40" cy="120" r="1"/><circle cx="92" cy="150" r=".8"/><circle cx="150" cy="118" r="1.1"/><circle cx="262" cy="132" r=".9"/><circle cx="318" cy="112" r="1.2"/><circle cx="356" cy="160" r=".8"/><circle cx="212" cy="150" r=".7"/><circle cx="70" cy="180" r=".7"/></g>',
            '<ellipse cx="200" cy="200" rx="260" ry="40" fill="#3d8bff" fill-opacity=".12"/><ellipse cx="200" cy="214" rx="200" ry="18" fill="#ff7a3d" fill-opacity=".08"/>',
            '<ellipse cx="200" cy="330" rx="230" ry="80" fill="#0b1122"/>',
            '<g fill="none" stroke-width="2"><ellipse cx="200" cy="330" rx="200" ry="70" stroke="#3d8bff" stroke-opacity=".35"/><ellipse cx="200" cy="330" rx="150" ry="52" stroke="#ff7a3d" stroke-opacity=".5"/><ellipse cx="200" cy="330" rx="100" ry="35" stroke="#3d8bff" stroke-opacity=".45"/></g>',
            '<path d="M60 308a160 56 0 0 1 120 -30" fill="none" stroke="#ffb36b" stroke-width="3" stroke-linecap="round"/><path d="M262 368a150 52 0 0 0 80 -24" fill="none" stroke="#8fd3ff" stroke-width="3" stroke-linecap="round"/>',
            '<ellipse cx="200" cy="330" rx="58" ry="20" fill="', accent, '" fill-opacity=".2"/>'
        );
    }

    function _tower(uint256 style, uint256 floors, string memory accent, uint32 invites) internal pure returns (string memory out) {
        uint256 w = style == 0 ? 24 : (style == 1 ? 46 : 38);
        uint256 fh = style == 0 ? 15 : 12;
        uint256 y = 336; // base of the ground floor
        for (uint256 i; i < floors; ++i) {
            out = string.concat(out, _box(200, y, w, fh, LEFT, LEFT, RIGHT), _bands(200, y, w, fh, accent));
            y -= fh;
        }
        out = string.concat(out, _box(200, y, w, 2, TOP, LEFT, RIGHT));
        if (style == 0) {
            out = string.concat(out, '<path d="M200 ', (y - w / 2 - 2).toString(), 'v-46" stroke="', accent, '" stroke-width="3"/><circle cx="200" cy="', (y - w / 2 - 50).toString(), '" r="5" fill="#fff"/>');
        } else if (style == 1) {
            out = string.concat(out, _box(200, y - 2, w / 2, 28, LEFT, LEFT, RIGHT), _bands(200, y - 2, w / 2, 28, accent), _box(200, y - 30, w / 2, 2, TOP, LEFT, RIGHT));
        } else {
            out = string.concat(
                '', out,
                '<ellipse cx="200" cy="', (y - w / 2).toString(), '" rx="', (w - 6).toString(), '" ry="12" fill="', accent, '" fill-opacity=".85"/>',
                '<path d="M', (200 - (w - 12)).toString(), " ", (y - w / 2).toString(), "a", (w - 12).toString(), " ", (w - 14).toString(), " 0 0 1 ", (2 * (w - 12)).toString(), ' 0z" fill="', accent, '" fill-opacity=".55" stroke="#fff" stroke-opacity=".7"/>'
            );
        }
        out = string.concat(out, _beacons(invites));
    }

    /// An isometric box: base centre (cx, y), half-width w, height h.
    function _box(uint256 cx, uint256 y, uint256 w, uint256 h, string memory top, string memory left, string memory right)
        internal
        pure
        returns (string memory)
    {
        return string.concat(
            _quad(_pt(cx - w, y - h), _pt(cx, y - h - w / 2), _pt(cx + w, y - h), _pt(cx, y - h + w / 2), top),
            _quad(_pt(cx - w, y - h), _pt(cx, y - h + w / 2), _pt(cx, y + w / 2), _pt(cx - w, y), left),
            _quad(_pt(cx, y - h + w / 2), _pt(cx + w, y - h), _pt(cx + w, y), _pt(cx, y + w / 2), right)
        );
    }

    function _quad(string memory a, string memory b, string memory c, string memory d, string memory fill)
        internal
        pure
        returns (string memory)
    {
        return string.concat('<path d="M', a, "L", b, "L", c, "L", d, 'Z" fill="', fill, '"/>');
    }

    /// A lit window band across both faces of a floor, in the district's colour.
    function _bands(uint256 cx, uint256 y, uint256 w, uint256 h, string memory accent) internal pure returns (string memory) {
        uint256 m = h / 2;
        return string.concat(
            '<path d="M', _pt(cx - w + 3, y - m), "L", _pt(cx - 3, y - m + w / 2 - 1), '" stroke="', accent, '" stroke-opacity=".5" stroke-width="2"/>',
            '<path d="M', _pt(cx + 3, y - m + w / 2 - 1), "L", _pt(cx + w - 3, y - m), '" stroke="', accent, '" stroke-width="2"/>'
        );
    }

    /// Up to 5 orange beacons along the ground, one per invite (cosmetic).
    function _beacons(uint32 invites) internal pure returns (string memory out) {
        uint256 n = invites > 5 ? 5 : invites;
        for (uint256 i; i < n; ++i) {
            uint256 x = 250 + i * 18;
            uint256 y = 352 - i * 6;
            out = string.concat(out, '<path d="M', x.toString(), " ", y.toString(), 'v-14" stroke="#ffb36b" stroke-width="2"/><circle cx="', x.toString(), '" cy="', (y - 17).toString(), '" r="3.5" fill="#fff"/>');
        }
    }

    function _frame(uint256 id, Building memory b, uint256 level, bool archon) internal pure returns (string memory) {
        return string.concat(
            '<rect x="10" y="10" width="380" height="380" rx="14" fill="none" stroke="#ffffff" stroke-opacity=".12"/>',
            '<text x="30" y="42" font-family="Helvetica,Arial,sans-serif" font-weight="700" font-size="12" letter-spacing="4" fill="#eef2fb">RESONANCE</text>',
            '<text x="30" y="74" font-family="Helvetica,Arial,sans-serif" font-weight="700" font-size="26" letter-spacing="2" fill="',
            archon ? "#ffb36b" : _accent(b.district),
            '">',
            archon ? "THE CORE" : _upperName(b.district),
            '</text><text x="30" y="94" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#8b93a8">',
            archon ? "The centre of every ring road" : string.concat(_styleName(b.style), b.earlyBird ? " \u00b7 early bird" : ""),
            '</text><text x="370" y="42" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-weight="700" font-size="18" fill="#eef2fb">',
            archon ? "No. 0" : string.concat("No. ", id.toString()),
            '</text><text x="370" y="60" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="10" letter-spacing="2" fill="#8fd3ff">LEVEL ',
            level.toString(),
            "</text></svg>"
        );
    }

    function _pt(uint256 x, uint256 y) internal pure returns (string memory) {
        return string.concat(x.toString(), " ", y.toString());
    }

    function _colonyName(uint8 d) internal pure returns (string memory) {
        if (d == 0) return "Velocity";
        if (d == 1) return "Echo";
        if (d == 2) return "Harmonic";
        if (d == 3) return "Pulse";
        return "Frequency";
    }

    function _upperName(uint8 d) internal pure returns (string memory) {
        if (d == 0) return "VELOCITY";
        if (d == 1) return "ECHO";
        if (d == 2) return "HARMONIC";
        if (d == 3) return "PULSE";
        return "FREQUENCY";
    }

    function _styleName(uint8 s) internal pure returns (string memory) {
        if (s == 0) return "Spire";
        if (s == 1) return "Stack";
        return "Dome";
    }

    /// The district colours, the same as the site's.
    function _accent(uint8 d) internal pure returns (string memory) {
        if (d == 0) return "#ff7a3d"; // Velocity
        if (d == 1) return "#8fd3ff"; // Echo
        if (d == 2) return "#ffb36b"; // Harmonic
        if (d == 3) return "#3d8bff"; // Pulse
        return "#c7a6ff"; // Frequency
    }
}
