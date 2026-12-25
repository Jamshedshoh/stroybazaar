# Supplier examples

The products the brief asks to work through (Part 9, item 7): the product type each is classified as and the
labels its supplier fills in. A supplier also picks the unit it is sold in, and writes a name and description.

## Portland cement

Classified as **Portland cement** [portland-cement]: Home Improvement & Building Supplies › Building Materials › Cement & concrete › Cement › Portland cement.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P1 | Cement grade | required | single choice | M300, M400, M500, M550, M600 | Both |
| P1 | Cement type | recommended | single choice | CEM I Portland cement, CEM II Portland-composite cement, CEM III Blast-furnace cement, CEM IV Pozzolanic cement, CEM V Composite cement | Both |
| P1 | Strength class | recommended | single choice | 32.5N, 32.5R, 42.5N, 42.5R, 52.5N, 52.5R | Both |
| P2 | Mineral additives | recommended | single choice | None (D0), Up to 5% (D5), Up to 20% (D20) | Both |
| P3 | Application | recommended | multiple choice | General construction, Concrete work, Masonry, Plastering, Floor screed, Foundation | Listing |
| P3 | Project type | optional | multiple choice | Residential, Commercial, Industrial, Public buildings, Infrastructure, Agricultural | Listing |
| P4 | Compressive strength | optional | number, MPa | — | Listing |
| P4 | Initial setting time | optional | number, min | — | Listing |
| P5 | Packaging | required | single choice | Bag, Big bag, Bulk | Both |
| P5 | Package weight | conditional: when Packaging is Bag | number, kg | — | Both |
| P6 | Standard | recommended | multiple choice | GOST 31108 (common cements), GOST 10178 (Portland cement), EN 197-1 (cement) | Listing |

## Concrete mix

Classified as **Sand-concrete mix** [sand-concrete-mix]: Home Improvement & Building Supplies › Building Materials › Adhesives, sealants & dry mixes › Dry mixes › Sand-concrete mix.

Bagged dry concrete mix (пескобетон); ready-mixed concrete is its own type.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P1 | Concrete or mortar grade | recommended | single choice | M200 (B15), M300 (B22.5), M400 (B30) | Both |
| P3 | Where it is used | optional | single choice | Indoor, Outdoor, Indoor and outdoor | Both |
| P4 | Lowest application temperature | optional | number, °C | — | Listing |
| P5 | Package weight | required | number, kg | — | Both |
| P5 | Packaging | optional | single choice | Bag | Listing |
| P6 | Standard | recommended | multiple choice | GOST 31357 (cement-based dry mixes) | Listing |

## Lumber

Classified as **Edged board** [edged-board]: Home Improvement & Building Supplies › Lumber & Composites › Sawn timber › Boards & beams › Edged board.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P2 | Wood species | required | single choice | Pine, Spruce, Larch, Birch, Oak, Beech, Ash, Poplar, Walnut | Both |
| P2 | Treatment | optional | single choice | Untreated, Antiseptic-treated, Fire-retardant treated, Heat-treated (thermowood) | Both |
| P5 | Lumber grade | recommended | single choice | Select, Grade 1, Grade 2, Grade 3, Grade 4 | Both |
| P5 | Moisture content | recommended | number, % | — | Both |
| P5 | Piece length | recommended | number, m | — | Both |
| P5 | Thickness | required | number, mm | — | Both |
| P5 | Width | required | number, mm | — | Both |
| P6 | Standard | recommended | multiple choice | GOST 8486 (softwood lumber) | Listing |

## Plywood

Classified as **Plywood** [plywood]: Home Improvement & Building Supplies › Lumber & Composites › Wood-based panels › Plywood.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P1 | Plywood grade | recommended | single choice | I/II, II/II, II/III, II/IV, III/III, III/IV, IV/IV | Both |
| P2 | Wood species | recommended | single choice | Birch, Pine, Spruce, Poplar | Both |
| P4 | Moisture resistant | optional | yes/no | — | Both |
| P4 | Formaldehyde emission class | optional | single choice | E0.5, E1, E2 | Both |
| P5 | Thickness | required | number, mm | — | Both |
| P5 | Length | recommended | number, mm | — | Both |
| P5 | Width | recommended | number, mm | — | Listing |
| P6 | Standard | recommended | multiple choice | GOST 3916 (plywood) | Listing |

## Roofing shingles

Classified as **Bitumen shingles** [bitumen-shingles]: Home Improvement & Building Supplies › Building Materials › Roofing › Soft roofing › Bitumen shingles.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P2 | Colour | recommended | single choice | Red, Brown, Green, Grey, Black, Terracotta | Both |
| P3 | Installation method | optional | multiple choice | Self-adhesive, Nail-down | Listing |
| P5 | Area per package | required | number, m² | — | Both |
| P6 | Standard | recommended | multiple choice | GOST 32806 (bitumen shingles) | Listing |

## Porcelain tile

Classified as **Porcelain floor tile** [porcelain-floor-tile]: Home Improvement & Building Supplies › Floors & Area Rugs › Tile › Ceramic & porcelain tile › Porcelain floor tile.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P1 | Tile shape | recommended | single choice | Square, Rectangle, Hexagon | Both |
| P1 | Series | optional | text | — | Listing |
| P2 | Finish | required | single choice | Matte, Polished, Lappato (semi-polished), Glossy, Textured | Both |
| P2 | Colour | recommended | single choice | any of its 16 values (see labels.md) | Both |
| P3 | Application | required | multiple choice | Floor, Wall, Facade | Both |
| P3 | Where it is used | recommended | single choice | Indoor, Outdoor, Indoor and outdoor | Both |
| P3 | Conditions of use | optional | multiple choice | Wet and humid rooms, High foot traffic | Both |
| P4 | Water absorption | recommended | number, % | — | Listing |
| P4 | Slip resistance | conditional: when Application is Floor | single choice | R9, R10, R11, R12, R13 | Both |
| P4 | Frost resistant | optional | yes/no | — | Both |
| P4 | Abrasion resistance (PEI) | recommended | single choice | PEI I, PEI II, PEI III, PEI IV, PEI V | Both |
| P5 | Length | required | number, mm | — | Both |
| P5 | Width | required | number, mm | — | Both |
| P5 | Thickness | recommended | number, mm | — | Both |
| P5 | Area per package | required | number, m² | — | Listing |
| P6 | Standard | recommended | multiple choice | ISO 13006 (ceramic tiles), EN 14411 (ceramic tiles) | Listing |

## Vinyl flooring

Classified as **Vinyl plank and tile (LVT, SPC)** [vinyl-plank]: Home Improvement & Building Supplies › Floors & Area Rugs › Vinyl & linoleum › Vinyl plank and tile (LVT, SPC).

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P2 | Colour | recommended | single choice | any of its 16 values (see labels.md) | Both |
| P3 | Installation method | required | multiple choice | Click lock, Adhesive | Both |
| P4 | Use class | recommended | single choice | Class 21, Class 22, Class 23, Class 31, Class 32, Class 33, Class 34 | Both |
| P4 | Suits underfloor heating | optional | yes/no | — | Both |
| P5 | Thickness | required | number, mm | — | Both |
| P5 | Wear layer | recommended | number, mm | — | Both |
| P5 | Area per package | required | number, m² | — | Listing |
| P5 | Length | optional | number, mm | — | Listing |
| P5 | Width | optional | number, mm | — | Listing |

## Paint

Classified as **Interior paint** [interior-paint]: Home Improvement & Building Supplies › Paint › Paints › Wall & ceiling paint › Interior paint.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P2 | Base | required | single choice | Acrylic (water-based), Latex (water-based), PVA (water-based), Silicone, Silicate | Both |
| P2 | Finish | recommended | single choice | Matte, Semi-matte, Satin, Semi-gloss, Glossy | Both |
| P2 | Colour | recommended | single choice | any of its 16 values (see labels.md) | Both |
| P3 | Suitable surfaces | recommended | multiple choice | Concrete, Plaster, Drywall, Brick, Wood | Both |
| P3 | Application method | optional | multiple choice | Brush, Roller, Spray | Listing |
| P3 | Conditions of use | optional | multiple choice | General purpose, Wet and humid rooms | Both |
| P3 | Application | optional | multiple choice | Wall, Ceiling | Both |
| P4 | Tintable | optional | yes/no | — | Both |
| P4 | Coverage | recommended | number, m²/L | — | Listing |
| P4 | Drying time | optional | number, h | — | Listing |
| P4 | Recoat time | optional | number, h | — | Listing |
| P4 | Lowest application temperature | optional | number, °C | — | Listing |
| P4 | Wet scrub resistance (EN 13300) | recommended | single choice | Class 1, Class 2, Class 3, Class 4, Class 5 | Both |
| P5 | Volume | recommended | number, L | — | Both |
| P5 | Package weight | recommended | number, kg | — | Both |
| P6 | Standard | recommended | multiple choice | GOST 28196 (water-dispersion paints) | Listing |

## PVC pipe

Classified as **Indoor drain pipe** [indoor-drain-pipe]: Home Improvement & Building Supplies › Plumbing › Pipes & fittings › Drain & sewer pipes › Indoor drain pipe.

PVC is sold here as drain pipe; water pipes are PP-R, PE or metal-plastic.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P2 | Material | recommended | single choice | Polypropylene (PP), PVC | Both |
| P3 | Medium | optional | multiple choice | Waste water | Listing |
| P5 | Outside diameter | required | number, mm | — | Both |
| P5 | Piece length | recommended | number, m | — | Both |
| P5 | Wall thickness | optional | number, mm | — | Listing |

## Copper fittings

Not in the approved catalog yet: batch 3, Pipe, Tubing, Hose & Fittings (see changelog.md).

Household plumbing here uses brass threaded fittings (Plumbing › Pipe fittings › Brass threaded fitting [brass-fitting]).

## THHN wire

Classified as **Single-core wire (PuGV)** [single-core-wire]: Home Improvement & Building Supplies › Electrical › Wire & cable › Power cable & wire › Single-core wire (PuGV).

THHN is a US wire; the single-core building wire sold here is PuGV.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P1 | Cable type | recommended | single choice | PuGV | Both |
| P3 | Where it is used | optional | single choice | Indoor, Outdoor, Underground, Indoor and outdoor | Both |
| P5 | Number of cores | required | single choice | 1 | Both |
| P5 | Conductor cross-section | required | number, mm² | — | Both |
| P5 | Conductor material | required | single choice | Copper, Aluminium | Both |
| P5 | Conductor | recommended | single choice | Solid, Stranded (flexible) | Both |
| P5 | Insulation | optional | single choice | PVC, Cross-linked polyethylene (XLPE), Rubber, Silicone | Both |
| P5 | Voltage | optional | number, V | — | Listing |
| P5 | Length in roll or coil | recommended | number, m | — | Both |
| P5 | Packaging | optional | single choice | Coil | Listing |
| P6 | Standard | recommended | multiple choice | GOST 31996 (power cables), IEC 60227 (PVC-insulated cables) | Listing |

## Circuit breakers

Classified as **Circuit breaker** [circuit-breaker]: Home Improvement & Building Supplies › Electrical › Circuit protection & distribution › Breakers, RCDs & relays › Circuit breaker.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P1 | Series | optional | text | — | Listing |
| P4 | Breaking capacity | recommended | single choice | 4.5 kA, 6 kA, 10 kA | Both |
| P5 | Rated current | required | number, A | — | Both |
| P5 | Poles | required | single choice | 1P, 1P+N, 2P, 3P, 3P+N, 4P | Both |
| P5 | Mounting | optional | single choice | DIN rail | Listing |
| P5 | Tripping curve | required | single choice | B, C, D | Both |
| P6 | Standard | recommended | multiple choice | IEC 60898-1 (circuit breakers) | Listing |

## HVAC filters

Not in the approved catalog yet: batch 4, Filtering (see changelog.md).

## Hex bolts

Not in the approved catalog yet: batch 3, Fastening & Joining (see changelog.md).

## Anchors

Not in the approved catalog yet: batch 3, Fastening & Joining (see changelog.md).

## Power tools

Classified as **Drill driver** [drill-driver]: Home Improvement & Building Supplies › Tools › Power tools › Drills & drivers › Drill driver.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P1 | Power source | required | single choice | Corded (mains), Cordless (battery) | Both |
| P1 | Configuration | conditional: when Power source is Cordless (battery) | single choice | Tool only (no battery), Kit | Both |
| P1 | Tool class | recommended | single choice | Household, Professional | Both |
| P1 | Model | recommended | text | — | Listing |
| P1 | Chuck or shank | recommended | single choice | Keyless chuck, Keyed chuck | Both |
| P3 | Battery platform | optional | text | — | Listing |
| P4 | No-load speed | optional | number, rpm | — | Listing |
| P4 | Maximum torque | recommended | number, N·m | — | Both |
| P5 | Voltage | conditional: when Power source is Cordless (battery) | number, V | — | Both |
| P5 | Battery capacity | optional | number, Ah | — | Listing |
| P5 | Power | recommended | number, W | — | Both |
| P5 | Weight | optional | number, kg | — | Listing |

## Safety glasses

Not in the approved catalog yet: batch 4, Safety Supplies (see changelog.md).

## Work gloves

Not in the approved catalog yet: batch 4, Safety Supplies (see changelog.md).

## Ladders

Classified as **Stepladder** [stepladder]: Home Improvement & Building Supplies › Tools › Building site equipment › Wheelbarrows & ladders › Stepladder.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P2 | Material | recommended | single choice | Aluminium, Steel, Fibreglass | Both |
| P5 | Maximum load | recommended | number, kg | — | Both |
| P5 | Number of steps | required | single choice | 3, 4, 5, 6, 7, 8, 10, 12 | Both |
| P5 | Height | optional | number, mm | — | Listing |

## Pumps

Classified as **Surface pump** [surface-pump]: Home Improvement & Building Supplies › Plumbing › Water heaters, pumps & tanks › Water pumps › Surface pump.

What the supplier fills in:

| Priority | Label | Requirement | Field type | Values | Listing/Filter |
| --- | --- | --- | --- | --- | --- |
| P4 | Maximum head | recommended | number, m | — | Both |
| P5 | Power | recommended | number, W | — | Both |
| P5 | Maximum flow | recommended | number, L/min | — | Both |
| P5 | Voltage | optional | number, V | — | Listing |
| P5 | Phases | optional | single choice | Single-phase, Three-phase | Both |

## Industrial bearings

Not in the approved catalog yet: batch 3, Power Transmission (see changelog.md).
