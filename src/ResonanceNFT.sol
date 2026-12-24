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

/// @title ResonanceNFT ("RESONANCE" / HOME)
/// @notice One NFT per home. 3,000 homes plus the Archon's Hall #0 on the Akropolis.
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
    /// Number of districts (cities), fixed at deploy. RESONANCE: 0 Heliopolis, 1 Astropolis, 2 Neapolis, 3 Kallipolis, 4 Thalassa.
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
        ERC721("RESONANCE", "HOME")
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

    /// @param district  0 Heliopolis, 1 Astropolis, 2 Neapolis, 3 Kallipolis, 4 Thalassa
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
        _safeMint(msg.sender, id);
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

    /// The art key of a home: colony-style-size (size by level: compact to 2, grand from 3).
    function artKey(uint256 id) public view returns (string memory) {
        _requireOwned(id);
        if (id == MAYOR_ID) return "akro";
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
            archon ? "The Archon's Hall" : string.concat("RESONANCE Home #", id.toString()),
            '","description":"A home in RESONANCE, the colonies of the ring above Elysium, launched on Montra. It earns its colony\'s token and grows with every level.","image":"',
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
            '[{"trait_type":"Colony","value":"',
            archon ? "Akropolis" : _colonyName(b.district),
            '"},{"trait_type":"Style","value":"',
            archon ? "Archon's Hall" : _styleName(b.style),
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
        if (d == 0) return "helio";
        if (d == 1) return "astro";
        if (d == 2) return "nea";
        if (d == 3) return "kalli";
        return "thal";
    }

    function _styleKey(uint8 st) internal pure returns (string memory) {
        if (st == 0) return "villa";
        if (st == 1) return "tower";
        return "temple";
    }

    // ─────────────────────────── Internals ───────────────────────────

    function supportsInterface(bytes4 interfaceId) public view override(ERC721Enumerable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    // ─────────────────────────── Image ───────────────────────────
    // A small painting of the home: the inside of the ring at golden hour (the habitable surface
    // curving up into the sky, distant white towns, the sun), a marble terrace, and the home in
    // isometric marble: one floor per level (up to 12 drawn), crowned by its style (villa roof,
    // observatory dome or temple pediment) in its colony's accent. Gold lanterns for invites.

    string private constant TOP = "#f4f2ea";
    string private constant LIT = "#e7e5dc";
    string private constant SHADE = "#b9b7ae";

    function _svg(uint256 id, Building memory b, uint256 level, bool archon) internal pure returns (string memory) {
        string memory accent = archon ? "#c5b28a" : _accent(b.district);
        uint256 style = archon ? 2 : b.style;
        uint256 floors = archon ? 3 : (level > 12 ? 12 : level);
        return string.concat(_backdrop(accent), _home(style, floors, accent, b.invites), _frame(id, b, level, archon));
    }

    function _backdrop(string memory accent) internal pure returns (string memory) {
        return string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs>',
            '<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1726"/><stop offset=".45" stop-color="#3f6f93"/><stop offset=".8" stop-color="#a8c7d8"/><stop offset="1" stop-color="#e4ebec"/></linearGradient>',
            '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#86a66c"/><stop offset="1" stop-color="#3f5a3c"/></linearGradient>',
            '<radialGradient id="u" cx=".78" cy=".16" r=".34"><stop offset="0" stop-color="#ffffff"/><stop offset=".1" stop-color="#eaf6ff" stop-opacity=".9"/><stop offset="1" stop-color="#eaf6ff" stop-opacity="0"/></radialGradient>',
            '<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e4ebec" stop-opacity="0"/><stop offset="1" stop-color="#e4ebec" stop-opacity=".75"/></linearGradient></defs>',
            '<rect width="400" height="400" fill="url(#s)"/><rect width="400" height="400" fill="url(#u)"/>',
            // the ring's silver structure arching overhead
            '<path d="M-20 76Q200 -8 420 76" fill="none" stroke="#dfe8ee" stroke-opacity=".55" stroke-width="7"/><path d="M-20 86Q200 2 420 86" fill="none" stroke="#9fb3c2" stroke-opacity=".45" stroke-width="2"/>',
            // the ring rising up the right of the sky, with towns and a haze line
            '<path d="M0 292C150 286 280 250 352 150C380 110 396 60 400 20V400H0Z" fill="url(#g)"/>',
            '<path d="M0 292C150 286 280 250 352 150C380 110 396 60 400 20" fill="none" stroke="#e8efe2" stroke-opacity=".55"/>',
            '<g fill="#f1efe6" fill-opacity=".85"><rect x="300" y="196" width="7" height="5"/><rect x="309" y="192" width="5" height="7"/><rect x="331" y="166" width="6" height="4"/><rect x="339" y="160" width="4" height="7"/><rect x="361" y="116" width="5" height="4"/><rect x="383" y="64" width="4" height="3"/><rect x="216" y="262" width="8" height="5"/><rect x="226" y="259" width="5" height="8"/></g>',
            '<g fill="#f4f6f8"><path d="M318 200l3-48 3 48z"/><path d="M352 152l2-40 2 40z"/><path d="M374 110l2-34 2 34z"/><path d="M230 262l3-46 3 46z"/></g>',
            '<rect y="230" width="400" height="80" fill="url(#h)"/>',
            '<g fill="none" stroke="#f4f2ea" stroke-opacity=".7" stroke-width="1.2"><path d="M200 128l5 3 5-3M218 120l4 2 4-2M232 132l4 2 4-2"/></g>',
            _terrace(accent)
        );
    }

    function _terrace(string memory accent) internal pure returns (string memory) {
        return string.concat(
            _box(200, 334, 112, 14, TOP, LIT, SHADE),
            _box(200, 320, 92, 10, "#8ea47a", accent, SHADE),
            _cypress(122, 318),
            _cypress(134, 324),
            _cypress(266, 324),
            _cypress(278, 318)
        );
    }

    function _home(uint256 style, uint256 floors, string memory accent, uint32 invites) internal pure returns (string memory out) {
        uint256 w = style == 1 ? 30 : (style == 0 ? 60 : 50);
        uint256 fh = style == 1 ? 15 : 13;
        uint256 y = 306; // base of the ground floor, on the terrace
        for (uint256 i; i < floors; ++i) {
            out = string.concat(out, _box(200, y, w, fh, TOP, LIT, SHADE), style == 2 ? _columns(200, y, w, fh) : _glass(200, y, w, fh));
            y -= fh;
        }
        if (style == 0) {
            out = string.concat(out, _box(200, y, w + 8, 4, TOP, LIT, SHADE), _box(200, y - 4, w / 2, 9, TOP, accent, SHADE), _arch(y));
        } else if (style == 1) {
            out = string.concat(out, _box(200, y, w + 6, 4, TOP, LIT, SHADE), _spire(y - 4, accent));
        } else {
            out = string.concat(out, _box(200, y, w + 4, 6, TOP, LIT, SHADE), _dome(y - 6, accent));
        }
        out = string.concat(out, _lanterns(invites));
    }

    /// An isometric box: base centre (cx, y), half-width w, height h.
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

    /// Window bands on both faces of a floor (warm light on the shaded side).
    /// Window bands on both faces of a floor, and one warm lit window.
    function _glass(uint256 cx, uint256 y, uint256 w, uint256 h) internal pure returns (string memory) {
        return string.concat(
            _quad(_pt(cx - w + 5, y - h + 6), _pt(cx - 5, y - h + w / 2 + 1), _pt(cx - 5, y + w / 2 - 5), _pt(cx - w + 5, y - 2), "#5d7480"),
            _quad(_pt(cx + 5, y - h + w / 2 + 1), _pt(cx + w - 5, y - h + 6), _pt(cx + w - 5, y - 2), _pt(cx + 5, y + w / 2 - 5), "#3d4f58"),
            '<path d="M',
            _pt(cx + w / 2, y - h / 2 - w / 4 + 3),
            'l6 -3v5l-6 3z" fill="#ffd99a" fill-opacity=".85"/>'
        );
    }

    /// Colonnade: dark cella behind marble columns on the lit face.
    /// Colonnade: dark cella behind marble columns on the lit face.
    function _columns(uint256 cx, uint256 y, uint256 w, uint256 h) internal pure returns (string memory out) {
        out = _quad(_pt(cx - w + 3, y - h + 2), _pt(cx - 3, y - h + w / 2), _pt(cx - 3, y + w / 2 - 2), _pt(cx - w + 3, y), "#4a5a60");
        for (uint256 i; i < 6; ++i) {
            uint256 x = cx - w + 4 + (i * (w - 8)) / 5;
            out = string.concat(out, '<rect x="', (x - 2).toString(), '" y="', (y - h + (x - (cx - w)) / 2).toString(), '" width="4" height="', h.toString(), '" fill="#f4f2ea"/>');
        }
    }


    /// A sweeping white arch over a villa.
    function _arch(uint256 y) internal pure returns (string memory) {
        return string.concat(
            '<path d="M138 ', (y + 34).toString(), "Q200 ", (y - 70).toString(), " 262 ", (y + 34).toString(),
            '" fill="none" stroke="#c9d0d6" stroke-width="7"/><path d="M138 ', (y + 32).toString(), "Q200 ", (y - 72).toString(), " 262 ", (y + 32).toString(),
            '" fill="none" stroke="#f6f8fa" stroke-width="4"/>'
        );
    }

    /// A tall needle spire with a glowing band in the colony accent.
    function _spire(uint256 y, string memory accent) internal pure returns (string memory) {
        return string.concat(
            '<path d="M193 ', y.toString(), "L200 ", (y - 104).toString(), "L200 ", y.toString(), 'Z" fill="#f6f8fa"/><path d="M200 ', y.toString(),
            "L200 ", (y - 104).toString(), "L207 ", y.toString(), 'Z" fill="#c4ccd3"/><path d="M196 ', (y - 34).toString(), "h8l-1 6h-6z",
            '" fill="', accent, '"/>'
        );
    }

    /// A glass lattice dome with silver ribs and a slim spire.
    function _dome(uint256 y, string memory accent) internal pure returns (string memory) {
        string memory ys = y.toString();
        return string.concat(
            '<ellipse cx="200" cy="', ys, '" rx="30" ry="7" fill="none" stroke="', accent, '" stroke-width="3"/><path d="M170 ', ys,
            'a30 30 0 0 1 60 0z" fill="#bcdde8" fill-opacity=".9" stroke="#eef3f6"/><path d="M185 ', ys, "a15 28 0 0 1 30 0M172 ", (y - 10).toString(),
            "h56M178 ", (y - 20).toString(), 'h44" fill="none" stroke="#f4f8fa" stroke-width="1.2"/><path d="M200 ', (y - 30).toString(),
            'v-18" stroke="#e2e8ec" stroke-width="2"/>'
        );
    }

    function _cypress(uint256 x, uint256 y) internal pure returns (string memory) {
        return string.concat(
            '<path d="M', x.toString(), " ", y.toString(), "c-6 0-7-10-5-20c1-8 4-16 5-22c1 6 4 14 5 22c2 10 1 20-5 20z", '" fill="#2f4a32"/>'
        );
    }

    /// Up to 5 gold lanterns along the terrace edge, one per invite (cosmetic).
    function _lanterns(uint32 invites) internal pure returns (string memory out) {
        uint256 n = invites > 5 ? 5 : invites;
        for (uint256 i; i < n; ++i) {
            uint256 x = 212 + i * 16;
            uint256 y = 344 - i * 8;
            out = string.concat(out, '<path d="M', x.toString(), " ", y.toString(), 'v-14" stroke="#c5b28a"/><circle cx="', x.toString(), '" cy="', (y - 16).toString(), '" r="3" fill="#ffe2a8"/>');
        }
    }

    function _frame(uint256 id, Building memory b, uint256 level, bool archon) internal pure returns (string memory) {
        return string.concat(
            '<rect x="10" y="10" width="380" height="380" fill="none" stroke="#e7e5dc" stroke-opacity=".55"/><rect x="15" y="15" width="370" height="370" fill="none" stroke="#e7e5dc" stroke-opacity=".2"/>',
            '<text x="32" y="44" font-family="Georgia,serif" font-size="11" letter-spacing="4" fill="#e7e5dc" fill-opacity=".75">RESONANCE</text>',
            '<text x="32" y="74" font-family="Georgia,serif" font-size="27" fill="#ffffff">',
            archon ? "Akropolis" : _colonyName(b.district),
            '</text><text x="32" y="94" font-family="Helvetica,Arial,sans-serif" font-size="11" fill="#e7e5dc" fill-opacity=".8">',
            archon ? "The Archon's Hall" : string.concat(_styleName(b.style), b.earlyBird ? " \u00b7 early bird" : ""),
            '</text><text x="368" y="44" text-anchor="end" font-family="Georgia,serif" font-size="18" fill="#ffffff">',
            archon ? "No. 0" : string.concat("No. ", id.toString()),
            '</text><text x="368" y="62" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="10" letter-spacing="2" fill="#c5b28a">LEVEL ',
            level.toString(),
            "</text></svg>"
        );
    }

    function _pt(uint256 x, uint256 y) internal pure returns (string memory) {
        return string.concat(x.toString(), " ", y.toString());
    }

    function _colonyName(uint8 d) internal pure returns (string memory) {
        if (d == 0) return "Heliopolis";
        if (d == 1) return "Astropolis";
        if (d == 2) return "Neapolis";
        if (d == 3) return "Kallipolis";
        return "Thalassa";
    }

    function _styleName(uint8 s) internal pure returns (string memory) {
        if (s == 0) return "Villa";
        if (s == 1) return "Tower";
        return "Temple";
    }

    /// Muted accents, the same as the site's colony accents.
    function _accent(uint8 d) internal pure returns (string memory) {
        if (d == 0) return "#c9a96a"; // Heliopolis, warm sun stone
        if (d == 1) return "#8e97b8"; // Astropolis, dusk slate
        if (d == 2) return "#c08f7c"; // Neapolis, terracotta
        if (d == 3) return "#7f9f82"; // Kallipolis, sage
        return "#6fa3a8"; // Thalassa, lagoon
    }
}
