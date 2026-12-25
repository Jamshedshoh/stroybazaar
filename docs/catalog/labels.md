# Label catalog (P1–P6)

Every label and its approved values. Suggestions: whether a supplier may type a value the list lacks (it waits for
the catalog team). Subgroups: how many subgroups use the label; Filter in: in how many of them buyers filter by it.

## P1 Product identity

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Product form | `product-form` | single choice | — | Powder, Liquid, Paste, Sheet, Roll, Board, Lump | no | 7 | 7 |  |
| Configuration | `configuration` | single choice | — | Single item, Tool only (no battery), Kit, Set, Replacement part, Accessory | no | 11 | 11 |  |
| Series | `series` | text | — | — | no | 5 | 0 | The maker's product line or series. |
| Model | `model` | text | — | — | no | 6 | 0 | The maker's model designation. |
| Cement type | `cement-type` | single choice | — | CEM I Portland cement, CEM II Portland-composite cement, CEM III Blast-furnace cement, CEM IV Pozzolanic cement, CEM V Composite cement | no | 1 | 1 | Cement type as GOST 31108 and EN 197-1 name it. |
| Cement grade | `cement-grade` | single choice | — | M300, M400, M500, M550, M600 | no | 1 | 1 | Strength grade as GOST 10178 names it. |
| Strength class | `strength-class` | single choice | — | 32.5N, 32.5R, 42.5N, 42.5R, 52.5N, 52.5R | no | 1 | 1 | Cement strength class as GOST 31108 and EN 197-1 name it (N normal, R rapid early strength). |
| Concrete or mortar grade | `concrete-grade` | single choice | — | M50, M75, M100 (B7.5), M150 (B12.5), M200 (B15), M250 (B20), M300 (B22.5), M350 (B25), M400 (B30) | no | 3 | 3 | Strength grade of concrete, mortar or a dry mix, with the matching concrete class where there is one. |
| Rebar class | `rebar-class` | single choice | — | A240 (A-I), A300 (A-II), A400 (A-III), A500, A500C, A600 | no | 1 | 1 | Class as GOST 34028 names it; the old GOST 5781 name in brackets. |
| Structure | `structure` | single choice | — | Solid, Hollow | no | 2 | 2 |  |
| Board type | `gypsum-board-type` | single choice | — | Standard (GKL), Moisture-resistant (GKLV), Fire-resistant (GKLO), Moisture- and fire-resistant (GKLVO) | no | 1 | 1 |  |
| Profile type | `drywall-profile-type` | single choice | — | CD (ceiling), UD (ceiling track), CW (wall stud), UW (wall track) | no | 1 | 1 |  |
| Filler coat | `filler-coat` | single choice | — | Base coat, Finishing coat, Universal | no | 1 | 1 |  |
| Plywood grade | `plywood-grade` | single choice | — | I/II, II/II, II/III, II/IV, III/III, III/IV, IV/IV | no | 1 | 1 | Face and back veneer grades as GOST 3916 names them. |
| OSB class (EN 300) | `osb-class` | single choice | — | OSB/2 (dry conditions), OSB/3 (humid conditions), OSB/4 (heavy-duty humid) | no | 1 | 1 |  |
| Fitting type | `fitting-type` | single choice | — | Elbow 90°, Elbow 45°, Tee, Cross, Coupling, Reducer, Threaded adapter, Union, Cap or plug, Crossover bend | no | 1 | 1 |  |
| Control | `mixer-control` | single choice | — | Single lever, Two handles, Thermostatic, Touch-free (sensor) | no | 1 | 1 |  |
| Stabilizer type | `stabilizer-type` | single choice | — | Relay, Electronic (thyristor), Servo (electromechanical), Inverter (double conversion) | no | 1 | 1 |  |
| Tile shape | `tile-shape` | single choice | — | Square, Rectangle, Hexagon | yes | 1 | 1 |  |
| Cable type | `cable-type` | single choice | — | VVG, VVGng, VVGng-LS, NYM, AVVG, PVS, ShVVP, KG, PuGV, SIP | yes | 1 | 1 |  |
| Power source | `power-source` | single choice | — | Corded (mains), Cordless (battery), Petrol, Pneumatic, Manual, Solar | no | 6 | 6 |  |
| Tool class | `tool-class` | single choice | — | Household, Professional | no | 4 | 4 |  |
| Chuck or shank | `chuck-type` | single choice | — | Keyless chuck, Keyed chuck, SDS-plus, SDS-max, Hex, Round (cylindrical) | no | 2 | 2 | How the bit is held: the tool's chuck, or the bit's shank. |
| Rim type | `rim-type` | single choice | — | Segmented, Turbo, Continuous rim | no | 1 | 1 |  |
| Beam colour | `beam-color` | single choice | — | Red, Green | no | 1 | 1 |  |
| Kind of cement | `cement-kind` | single choice | — | Portland cement, White cement, Sulfate-resisting cement | no | 1 | 1 |  |
| Lime or gypsum | `binder-kind` | single choice | — | Building lime, Building gypsum (ganch) | no | 1 | 1 |  |
| Concrete or mortar | `ready-mix-kind` | single choice | — | Ready-mixed concrete, Ready-mixed mortar | no | 1 | 1 |  |
| Kind of concrete product | `concrete-product-kind` | single choice | — | Paving slab, Kerb stone, Foundation block, Hollow-core floor slab, Concrete well ring | no | 1 | 1 |  |
| Kind of admixture | `admixture-kind` | single choice | — | Plasticizer, Anti-freeze admixture, Hardening accelerator | no | 1 | 1 |  |
| Kind of brick | `brick-kind` | single choice | — | Ceramic common brick, Ceramic facing brick, Sand-lime brick, Fire brick | no | 1 | 1 |  |
| Kind of block | `block-kind` | single choice | — | Aerated concrete block, Expanded-clay concrete block, Concrete block (cinder block), Ceramic block, Gypsum partition block | no | 1 | 1 |  |
| Kind of stone | `stone-kind` | single choice | — | Rubble stone, Facing stone | no | 1 | 1 |  |
| Kind of rebar | `rebar-kind` | single choice | — | Deformed rebar, Smooth rebar, Composite (fibreglass) rebar | no | 1 | 1 |  |
| Wire or mesh | `wire-mesh-kind` | single choice | — | Binding wire, Wire rod, Welded mesh, Chain-link mesh | no | 1 | 1 |  |
| Kind of rolled steel | `rolled-steel-kind` | single choice | — | Steel angle, Steel channel, Steel I-beam, Steel profile tube, Steel sheet | no | 1 | 1 |  |
| Kind of board | `building-board-kind` | single choice | — | Gypsum board, Cement board | no | 1 | 1 |  |
| Profile or accessory | `drywall-item-kind` | single choice | — | Drywall metal profile, Joint tape, Direct hanger | no | 1 | 1 |  |
| Plaster or filler | `plaster-kind` | single choice | — | Gypsum plaster, Cement plaster, Wall filler (putty) | no | 1 | 1 |  |
| Kind of insulation | `insulation-kind` | single choice | — | Stone wool insulation, Glass wool insulation, Expanded polystyrene board, Extruded polystyrene board, Foil-faced foam insulation | no | 1 | 1 |  |
| Kind of roofing sheet | `roof-sheet-kind` | single choice | — | Metal roof tile, Profiled steel sheet, Fibre-cement slate, Cellular polycarbonate, Solid polycarbonate, Bitumen corrugated sheet | no | 1 | 1 |  |
| Kind of roof accessory | `roof-accessory-kind` | single choice | — | Gutters & downpipes, Roof underlay membrane | no | 1 | 1 |  |
| Kind of cladding | `cladding-kind` | single choice | — | Vinyl siding, Metal siding, Aluminium composite panel, Facade panel | no | 1 | 1 |  |
| Kind of waterproofing | `waterproofing-kind` | single choice | — | Bitumen roll membrane, Coating waterproofing, Penetrating waterproofing, Polyethylene film | no | 1 | 1 |  |
| Kind of dry mix | `dry-mix-kind` | single choice | — | Tile adhesive, Block adhesive, Masonry mortar mix, Sand-concrete mix, Self-levelling floor compound, Floor screed mix, Tile grout | no | 1 | 1 |  |
| Sealant or foam | `sealant-kind` | single choice | — | Silicone sealant, Acrylic sealant, Polyurethane foam | no | 1 | 1 |  |
| Kind of adhesive | `adhesive-kind` | single choice | — | Assembly adhesive (liquid nails), PVA glue, Foam adhesive | no | 1 | 1 |  |
| Kind of aggregate | `aggregate-kind` | single choice | — | Building sand, Crushed stone, Sand and gravel mix, Expanded clay | no | 1 | 1 |  |
| Kind of sawn timber | `sawn-timber-kind` | single choice | — | Edged board, Unedged board, Timber beam, Batten | no | 1 | 1 |  |
| Kind of planed timber | `planed-timber-kind` | single choice | — | Tongue-and-groove board, Wood lining (clapboard), Block house, Wooden mouldings | no | 1 | 1 |  |
| Kind of panel | `wood-panel-kind` | single choice | — | Plywood, OSB board, Chipboard, Laminated chipboard, MDF board, Hardboard, Cement-bonded particle board | no | 1 | 1 |  |
| Kind of decking | `decking-kind` | single choice | — | Composite decking (WPC), Wood decking | no | 1 | 1 |  |
| Kind of drill or driver | `drill-driver-kind` | single choice | — | Drill driver, Impact drill, Rotary hammer, Demolition hammer, Impact driver, Impact wrench, Mixer drill | no | 1 | 1 |  |
| Kind of grinder or sander | `grinder-kind` | single choice | — | Angle grinder, Random orbital sander, Belt sander, Bench grinder | no | 1 | 1 |  |
| Kind of saw | `power-saw-kind` | single choice | — | Circular saw, Jigsaw, Reciprocating saw, Mitre saw, Cut-off saw, Wall chaser | no | 1 | 1 |  |
| Kind of power tool | `power-tool-kind` | single choice | — | Heat gun, Electric planer, Router, Oscillating multi-tool, Nail gun | no | 1 | 1 |  |
| Kind of striking tool | `striking-tool-kind` | single choice | — | Hammer, Sledgehammer, Mallet, Pry bar and crowbar | no | 1 | 1 |  |
| Kind of hand tool | `hand-tool-kind` | single choice | — | Spanner, Adjustable wrench, Pipe wrench, Socket set, Screwdriver, Pliers and cutters, Hex keys | no | 1 | 1 |  |
| Kind of cutting tool | `cutting-tool-kind` | single choice | — | Wood saw, Hacksaw, Utility knife, Tin snips, Bolt cutter, Pipe cutter | no | 1 | 1 |  |
| Kind of masonry tool | `masonry-tool-kind` | single choice | — | Bricklaying trowel, Putty knife and notched trowel, Plastering float, Plaster straightedge, Tile cutter | no | 1 | 1 |  |
| Kit or stapler | `tool-kit-kind` | single choice | — | Tool kit, Staple gun | no | 1 | 1 |  |
| Kind of measuring tool | `measuring-tool-kind` | single choice | — | Tape measure, Spirit level, Laser level, Laser distance meter, Square, Chalk line | no | 1 | 1 |  |
| Kind of disc or blade | `disc-blade-kind` | single choice | — | Abrasive cutting disc, Grinding disc, Flap disc, Diamond blade, Circular saw blade, Jigsaw and reciprocating saw blades | no | 1 | 1 |  |
| Kind of bit | `bit-kind` | single choice | — | Drill bit, Hammer drill bit (SDS), Core bit, Hammer chisel and point, Screwdriver bits | no | 1 | 1 |  |
| Battery or charger | `tool-battery-kind` | single choice | — | Tool battery, Tool battery charger | no | 1 | 1 |  |
| Kind of machine | `site-machine-kind` | single choice | — | Concrete mixer, Plate compactor, Concrete vibrator, Air compressor | no | 1 | 1 |  |
| Wheelbarrow or ladder | `site-equipment-kind` | single choice | — | Wheelbarrow, Stepladder, Extension and combination ladder | no | 1 | 1 |  |
| Box or bag | `tool-storage-kind` | single choice | — | Toolbox and organiser, Tool bag and belt | no | 1 | 1 |  |
| Kind of pipe | `pressure-pipe-kind` | single choice | — | PP-R pipe, Polyethylene water pipe, Metal-plastic pipe (PEX-AL-PEX), PEX pipe, Steel water and gas pipe | no | 1 | 1 |  |
| Kind of drain pipe | `drain-pipe-kind` | single choice | — | Indoor drain pipe, Outdoor sewer pipe, Twin-wall corrugated sewer pipe | no | 1 | 1 |  |
| Fitting system | `fitting-system` | single choice | — | PP-R fitting, Metal-plastic pipe fitting, Brass threaded fitting, Polyethylene compression fitting, Drain and sewer fitting | no | 1 | 1 |  |
| Cylinder type | `cylinder-type` | single choice | — | Key / key, Key / thumbturn | no | 0 | 0 |  |
| Head | `head-type` | single choice | — | Countersunk, Pan, Hex, Press washer | no | 0 | 0 |  |
| Drive | `drive-type` | single choice | — | Phillips (PH), Pozidriv (PZ), Torx, Hex socket, Slotted | no | 0 | 0 |  |
| Kind of pipe accessory | `pipe-accessory-kind` | single choice | — | Pipe clip, Pipe insulation, Thread sealing | no | 1 | 1 |  |
| Kind of valve | `valve-kind` | single choice | — | Ball valve, Check valve, Gate valve, Pressure-reducing valve, Y-strainer, Thermostatic mixing valve, Radiator valve | no | 1 | 1 |  |
| Kind of toilet item | `toilet-kind` | single choice | — | Toilet, Squat toilet, Concealed toilet frame, Toilet cistern, Toilet seat | no | 1 | 1 |  |
| Kind of sink | `sink-kind` | single choice | — | Washbasin, Kitchen sink | no | 1 | 1 |  |
| Bath or shower | `bath-shower-kind` | single choice | — | Bathtub, Shower enclosure, Shower tray, Shower set | no | 1 | 1 |  |
| Kind of mixer | `mixer-kind` | single choice | — | Basin mixer, Kitchen mixer, Bath and shower mixer, Hygienic shower | no | 1 | 1 |  |
| Kind of drain or connector | `drain-connector-kind` | single choice | — | Siphon (trap), Floor drain, Flexible connector hose, Toilet pan connector | no | 1 | 1 |  |
| Kind of water heater | `water-heater-kind` | single choice | — | Electric storage water heater, Instant electric water heater, Gas water heater | no | 1 | 1 |  |
| Kind of pump | `pump-kind` | single choice | — | Circulation pump, Surface pump, Submersible well pump, Pressure booster pump, Pumping station, Drainage pump | no | 1 | 1 |  |
| Kind of tank | `tank-kind` | single choice | — | Water storage tank, Expansion vessel, Septic tank | no | 1 | 1 |  |
| Kind of filter | `water-filter-kind` | single choice | — | Under-sink water filter, Reverse osmosis system, Mains water filter, Filter cartridge | no | 1 | 1 |  |
| Kind of data cable | `data-cable-kind` | single choice | — | Twisted pair (UTP, FTP), Coaxial cable | no | 1 | 1 |  |
| Kind of wiring device | `wiring-device-kind` | single choice | — | Power socket, Light switch, Dimmer, Data and TV socket, Cover frame | no | 1 | 1 |  |
| Kind of protective device | `protective-device-kind` | single choice | — | Circuit breaker, Residual current device (RCD), RCBO (combined breaker and RCD), Surge protective device, Voltage monitoring relay | no | 1 | 1 |  |
| Board or meter | `distribution-kind` | single choice | — | Distribution board, Electricity meter | no | 1 | 1 |  |
| Kind of item | `cable-management-kind` | single choice | — | Cable trunking, Corrugated conduit, Rigid conduit, Flush box, Junction box, Cable ties, Wire connectors, Insulating tape | no | 1 | 1 |  |
| Kind of lead or adapter | `extension-kind` | single choice | — | Extension lead, Cable reel, Surge-protected power strip, Plug adapter | no | 1 | 1 |  |
| Stabilizer or UPS | `power-quality-kind` | single choice | — | Voltage stabilizer, Uninterruptible power supply (UPS) | no | 1 | 1 |  |
| Interior or facade | `wall-paint-kind` | single choice | — | Interior paint, Exterior (facade) paint | no | 1 | 1 |  |
| Kind of enamel | `enamel-kind` | single choice | — | Alkyd enamel (PF-115), Rust-converting enamel (3-in-1), Floor paint, Heat-resistant paint | no | 1 | 1 |  |
| Primer or solvent | `primer-kind` | single choice | — | Deep-penetrating primer, Bonding primer (Betonkontakt), Metal primer (GF-021), Solvent & thinner | no | 1 | 1 |  |
| Kind of wood finish | `wood-finish-kind` | single choice | — | Varnish, Wood stain, Wood preservative, Wood oil | no | 1 | 1 |  |
| Brush, roller or tray | `painting-tool-kind` | single choice | — | Paint brush, Paint roller, Paint tray | no | 1 | 1 |  |
| Tape or sheeting | `masking-kind` | single choice | — | Masking tape, Protective sheeting | no | 1 | 1 |  |
| Kind of tile | `tile-kind` | single choice | — | Porcelain floor tile, Ceramic floor tile, Ceramic wall tile, Clinker tile, Décor & border tiles, Mosaic | no | 1 | 1 |  |
| Spacers or trim | `tile-accessory-kind` | single choice | — | Tile spacers & levelling clips, Tile trim | no | 1 | 1 |  |
| Kind of wood flooring | `wood-floor-kind` | single choice | — | Engineered wood flooring, Solid wood flooring, Parquet blocks | no | 1 | 1 |  |
| Linoleum or vinyl | `resilient-floor-kind` | single choice | — | Linoleum, Vinyl plank and tile (LVT, SPC) | no | 1 | 1 |  |
| Carpet, rug or mat | `carpet-kind` | single choice | — | Wall-to-wall carpet, Area rug, Door mat | no | 1 | 1 |  |
| Kind of item | `floor-accessory-kind` | single choice | — | Underlay, Skirting board, Threshold strip | no | 1 | 1 |  |
| Kind of scaffolding | `scaffolding-kind` | single choice | — | Frame scaffolding, Wedge-lock scaffolding, Mobile scaffold tower | no | 0 | 0 |  |
| Kind of formwork item | `formwork-kind` | single choice | — | Panel formwork, Telescopic prop, Formwork ties & clamps | no | 0 | 0 |  |
| Kind of moulding | `moulding-kind` | single choice | — | Ceiling coving, Wall moulding, Door casing, Decorative column, Ceiling rose | no | 0 | 0 |  |
| Kind of wall panel | `wall-panel-kind` | single choice | — | PVC panels, MDF panels, 3D gypsum panels, Slatted panels (WPC) | no | 0 | 0 |  |
| Kind of ceiling item | `ceiling-kind` | single choice | — | Mineral fibre tiles, Metal cassettes, Slat ceiling, Suspension grid | no | 0 | 0 |  |
| Kind of fencing | `fence-kind` | single choice | — | Welded mesh panels (3D), Metal pickets, Fence posts | no | 0 | 0 |  |
| Kind of gate | `gate-kind` | single choice | — | Swing gates, Sliding gates, Wicket gate, Gate opener | no | 0 | 0 |  |
| Kind of sheet | `plastic-sheet-kind` | single choice | — | Acrylic sheet (plexiglass), Foamed PVC sheet, PET sheet | no | 0 | 0 |  |
| Kind of engineered timber | `engineered-wood-kind` | single choice | — | Glulam beam, LVL beam, Timber I-joist | no | 0 | 0 |  |
| Kind of stair part | `stair-part-kind` | single choice | — | Stair tread, Riser, Baluster, Handrail, Newel post | no | 0 | 0 |  |
| Kind of flooring | `rubber-floor-kind` | single choice | — | Rubber tiles, Rubber rolls, Gym flooring mats, Interlocking garage tiles | no | 0 | 0 |  |
| Kind of solar panel | `solar-panel-kind` | single choice | — | Monocrystalline, Polycrystalline, Flexible | no | 0 | 0 |  |
| Kind of device | `solar-electronics-kind` | single choice | — | Hybrid inverter, Grid-tie inverter, Off-grid inverter, MPPT charge controller, PWM charge controller | no | 0 | 0 |  |
| Kind of detector | `detector-kind` | single choice | — | Smoke detector, Heat detector, Gas leak detector, Carbon monoxide detector | no | 0 | 0 |  |
| Kind of extinguisher | `extinguisher-kind` | single choice | — | Powder extinguisher, CO₂ extinguisher, Foam or water extinguisher, Fire blanket | no | 0 | 0 |  |
| Kind of equipment | `cctv-kind` | single choice | — | IP camera, Analogue camera (AHD), Video recorder (NVR, DVR), CCTV kit | no | 0 | 0 |  |
| Kind of device | `security-device-kind` | single choice | — | Alarm kit, Motion sensor, Audio intercom, Video intercom, Doorbell | no | 0 | 0 |  |
| Kind of item | `battery-kind` | single choice | — | Batteries, Rechargeable batteries, Battery charger, Power bank, Storage battery (AGM, gel, LiFePO₄) | no | 0 | 0 |  |
| Kind of item | `tv-accessory-kind` | single choice | — | TV wall mount, TV antenna, Satellite dish & receiver | no | 0 | 0 |  |
| Kind of cable | `av-cable-kind` | single choice | — | HDMI cable, USB cable, Audio cable, Adapter | no | 0 | 0 |  |
| Kind of tester | `tester-kind` | single choice | — | Multimeter, Voltage tester, Clamp meter, Insulation tester | no | 0 | 0 |  |
| Kind of tool | `wire-tool-kind` | single choice | — | Wire stripper, Crimping tool, Cable cutter, Insulated screwdrivers | no | 0 | 0 |  |
| Kind of item | `hose-kind` | single choice | — | Garden hose, Hose reel, Hose connector, Spray gun | no | 0 | 0 |  |
| Kind of item | `drip-kind` | single choice | — | Drip tape, Drip hose, Drippers, Drip irrigation kit | no | 0 | 0 |  |
| Kind of item | `sprinkler-kind` | single choice | — | Rotary sprinkler, Oscillating sprinkler, Pop-up sprinkler, Watering timer | no | 0 | 0 |  |
| Kind of part | `repair-part-kind` | single choice | — | Tap cartridge, Cistern fill valve, Flush mechanism, Gaskets & O-rings, Shower hose & head | no | 0 | 0 |  |
| Kind of item | `drain-tool-kind` | single choice | — | Plunger, Drain auger, Drain cleaner | no | 0 | 0 |  |
| Kind of decorative plaster | `decorative-plaster-kind` | single choice | — | Venetian plaster, Bark beetle texture, Textured plaster, Microcement | no | 0 | 0 |  |
| Kind of paint | `effect-paint-kind` | single choice | — | Metallic, Pearl, Chalk paint, Craft acrylic | no | 0 | 0 |  |
| Kind of machine | `woodworking-machine-kind` | single choice | — | Table saw, Planer-thicknesser, Band saw, Wood lathe | no | 0 | 0 |  |
| Kind of clamp | `clamp-kind` | single choice | — | F-clamp, Quick clamp, Bench vise, Corner clamp | no | 0 | 0 |  |
| Kind of tool | `joinery-tool-kind` | single choice | — | Wood chisels, Hand plane, Rasps & files | no | 0 | 0 |  |
| Kind of jack | `jack-kind` | single choice | — | Bottle jack, Trolley jack, Scissor jack, Axle stand | no | 0 | 0 |  |
| Kind of device | `car-power-kind` | single choice | — | Jump starter, Car battery charger, Tyre inflator | no | 0 | 0 |  |
| Kind of handle | `door-handle-kind` | single choice | — | Lever on rose, Lever on plate, Door knob, Pull handle, Sliding door handle | no | 0 | 0 |  |
| Kind of lock | `lock-kind` | single choice | — | Mortise lock, Rim lock, Cylinder, Latch, Smart lock | no | 0 | 0 |  |
| Kind of hinge | `hinge-kind` | single choice | — | Butterfly hinge, Butt hinge, Concealed hinge, Lift-off hinge | no | 0 | 0 |  |
| Kind of item | `door-control-kind` | single choice | — | Door closer, Door stop, Door viewer, Door chain | no | 0 | 0 |  |
| Kind of item | `window-hardware-kind` | single choice | — | Window handle, Tilt-and-turn fittings, Child lock, Opening limiter | no | 0 | 0 |  |
| Kind of handle | `cabinet-handle-kind` | single choice | — | Bar handle, Bow handle, Cabinet knob, Profile handle | no | 0 | 0 |  |
| Kind of hinge | `furniture-hinge-kind` | single choice | — | Full overlay, Half overlay, Inset, Angle hinge | no | 0 | 0 |  |
| Kind of slide | `slide-kind` | single choice | — | Ball-bearing slide, Roller slide, Concealed (undermount) slide, Drawer system | no | 0 | 0 |  |
| Kind of item | `furniture-fitting-kind` | single choice | — | Furniture leg, Lift mechanism (gas strut), Shelf support, Cabinet connector | no | 0 | 0 |  |
| Kind of item | `gate-hardware-kind` | single choice | — | Gate hinge, Latch & bolt, Sliding gate kit (rollers, rail), Garage door springs & rollers | no | 0 | 0 |  |
| Kind of connector | `connector-kind` | single choice | — | Angle bracket, Mending plate & strap, Joist hanger, Post base & cap, Shelf bracket | no | 0 | 0 |  |
| Kind of hook | `hook-kind` | single choice | — | Wall hook, Adhesive hook, Hook rail, Garage & utility hook, Picture hanger | no | 0 | 0 |  |
| Kind of item | `security-hardware-kind` | single choice | — | Padlock, Safe, Key box, Hasp & staple | no | 0 | 0 |  |
| Mailbox or number | `mailbox-kind` | single choice | — | Mailbox, House number & sign | no | 0 | 0 |  |
| Kind of unit | `ac-kind` | single choice | — | Wall split system, Multi-split system, Floor-ceiling unit, Cassette unit, Ducted unit, Portable air conditioner, Window air conditioner, Air-to-water heat pump | no | 0 | 0 |  |
| Kind of item | `ac-accessory-kind` | single choice | — | Copper pipe kit, Outdoor unit bracket, Condensate pump, Remote control, Pipe insulation & tape | no | 0 | 0 |  |
| Kind of boiler | `boiler-kind` | single choice | — | Wall-hung gas boiler, Floor-standing gas boiler, Electric boiler, Solid fuel boiler, Diesel boiler | no | 0 | 0 |  |
| Kind of radiator | `radiator-kind` | single choice | — | Bimetal, Aluminium, Steel panel, Cast iron, Tubular & designer | no | 0 | 0 |  |
| Kind of item | `heating-accessory-kind` | single choice | — | Thermostatic head, Expansion tank, Manifold, Air vent, Radiator bracket | no | 0 | 0 |  |
| Kind of system | `floor-heating-kind` | single choice | — | Heating cable, Heating mat, Infrared film, Water underfloor heating kit | no | 0 | 0 |  |
| Kind of thermostat | `thermostat-kind` | single choice | — | Room thermostat, Programmable thermostat, Underfloor heating thermostat, Wi-Fi thermostat | no | 0 | 0 |  |
| Kind of heater | `heater-kind` | single choice | — | Oil-filled radiator, Convector, Fan heater, Infrared heater, Heat cannon | no | 0 | 0 |  |
| Kind of item | `fireplace-kind` | single choice | — | Electric fireplace, Wood-burning stove, Sauna stove, Fireplace insert, Chimney pipe | no | 0 | 0 |  |
| Kind of fan | `exhaust-fan-kind` | single choice | — | Bathroom fan, Kitchen & window fan, Inline duct fan, Roof fan | no | 0 | 0 |  |
| Kind of item | `duct-kind` | single choice | — | Round duct, Flat duct, Flexible duct, Grille & diffuser, Back-draught valve | no | 0 | 0 |  |
| Kind of unit | `air-supply-kind` | single choice | — | Wall-mounted recuperator, Ducted air handling unit, Supply air valve | no | 0 | 0 |  |
| Purifier or filter | `purifier-kind` | single choice | — | Air purifier, Replacement filter | no | 0 | 0 |  |
| Kind of unit | `humidity-kind` | single choice | — | Humidifier, Dehumidifier, Air washer | no | 0 | 0 |  |
| Kind of fan | `portable-fan-kind` | single choice | — | Pedestal fan, Desk fan, Tower fan, Wall fan | no | 0 | 0 |  |
| Kind of bulb | `bulb-kind` | single choice | — | LED bulb, LED filament bulb, LED tube, Halogen bulb, Fluorescent & energy-saving lamp, Incandescent bulb | no | 0 | 0 |  |
| Kind of item | `smart-light-kind` | single choice | — | Smart bulb, Smart LED strip, Smart ceiling light | no | 0 | 0 |  |
| Kind of light | `ceiling-light-kind` | single choice | — | Chandelier, Ceiling light, Pendant, Downlight & spotlight, Track light | no | 0 | 0 |  |
| Kind of light | `wall-light-kind` | single choice | — | Sconce, Mirror & vanity light, Picture light, Step light | no | 0 | 0 |  |
| Kind of lamp | `lamp-kind` | single choice | — | Table lamp, Desk lamp, Floor lamp, Night light, Lampshade | no | 0 | 0 |  |
| Kind of light | `commercial-light-kind` | single choice | — | LED panel (600×600), Linear & batten light, Damp-proof light | no | 0 | 0 |  |
| Kind of item | `led-strip-kind` | single choice | — | LED strip, Power supply (driver), Aluminium profile, Controller & dimmer | no | 0 | 0 |  |
| Kind of light | `outdoor-light-kind` | single choice | — | Outdoor wall light, Garden & path light, Bollard, Street light, Outdoor festoon lights | no | 0 | 0 |  |
| With or without light | `ceiling-fan-kind` | single choice | — | With light, Without light | no | 0 | 0 |  |
| Kind of part | `lighting-part-kind` | single choice | — | Lampholder, Transformer & driver, Motion & light sensor, Ceiling hook & canopy | no | 0 | 0 |  |
| Kind of vanity | `vanity-kind` | single choice | — | Floor-standing, Wall-hung, Without basin | no | 0 | 0 |  |
| Kind of item | `bath-storage-kind` | single choice | — | Tall cabinet, Mirror cabinet, Wall cabinet, Shelf | no | 0 | 0 |  |
| Kind of accessory | `bath-accessory-kind` | single choice | — | Towel rail & ring, Toilet roll holder, Soap dish & dispenser, Toilet brush, Shower curtain & rail, Grab bar, Shower seat, Accessory set | no | 0 | 0 |  |
| Kind of towel rail | `towel-rail-kind` | single choice | — | Water, Electric, Dual fuel | no | 0 | 0 |  |
| Kind of item | `kitchen-cabinet-kind` | single choice | — | Kitchen set, Base unit, Wall unit, Tall unit, Sink unit | no | 0 | 0 |  |
| Kind of item | `countertop-kind` | single choice | — | Countertop, Splashback panel, Edge & joint strips | no | 0 | 0 |  |
| Kind of item | `kitchen-storage-kind` | single choice | — | Pull-out basket, Dish rack, Cutlery tray, Corner carousel, Built-in waste bin | no | 0 | 0 |  |
| Kind of accessory | `sink-accessory-kind` | single choice | — | Food waste disposer, Built-in soap dispenser, Strainer & plug, Over-sink colander & board | no | 0 | 0 |  |
| Kind of door | `interior-door-kind` | single choice | — | Hinged door, Sliding door, Folding door, Wardrobe door | no | 0 | 0 |  |
| Kind of part | `door-frame-kind` | single choice | — | Door frame, Casing, Extension board | no | 0 | 0 |  |
| Kind of door | `entrance-door-kind` | single choice | — | Steel door, Wooden door, PVC or aluminium door, Insulated (thermal-break) door | no | 0 | 0 |  |
| Kind of window | `window-kind` | single choice | — | PVC window, Aluminium window, Wooden window, Balcony door, Balcony glazing | no | 0 | 0 |  |
| Kind of item | `sill-kind` | single choice | — | Window sill, Reveal panel, Outside drip sill | no | 0 | 0 |  |
| Kind of item | `garage-door-kind` | single choice | — | Sectional door, Roller door, Swing doors, Opener | no | 0 | 0 |  |
| Kind of screen | `screen-kind` | single choice | — | Framed screen, Roller screen, Door screen | no | 0 | 0 |  |
| Kind of item | `seal-kind` | single choice | — | Door seal, Window seal, Door bottom sweep, Threshold | no | 0 | 0 |  |
| Kind of screw | `screw-kind` | single choice | — | Drywall screw, Wood screw, Self-drilling metal screw, Roofing screw, Furniture screw (confirmat), Machine screw | no | 0 | 0 |  |
| Kind of bolt | `bolt-kind` | single choice | — | Hex bolt, Carriage bolt, Socket cap screw, Eye bolt | no | 0 | 0 |  |
| Kind of nut | `nut-kind` | single choice | — | Hex nut, Lock nut (nylon insert), Flange nut, Wing nut, Cap nut, Coupling nut | no | 0 | 0 |  |
| Kind of washer | `washer-kind` | single choice | — | Flat washer, Spring washer, Penny washer, Sealing washer (EPDM) | no | 0 | 0 |  |
| Kind of plug | `plug-kind` | single choice | — | Nylon plug, Frame fixing, Hammer-in fixing, Drywall & cavity anchor, Insulation fixing | no | 0 | 0 |  |
| Kind of anchor | `anchor-kind` | single choice | — | Wedge anchor, Sleeve anchor, Drop-in anchor, Chemical anchor, Hook & eye anchor | no | 0 | 0 |  |
| Kind of nail | `nail-kind` | single choice | — | Construction nail, Roofing nail, Finishing nail, Ring & screw nail, Collated nails (for nail guns) | no | 0 | 0 |  |
| Rivet or rivet nut | `rivet-kind` | single choice | — | Blind rivet, Rivet nut | no | 0 | 0 |  |
| Kind of hose | `industrial-hose-kind` | single choice | — | Rubber water & air hose, Hydraulic hose, Pneumatic hose, Suction & delivery hose, Oil & fuel hose, Gas & welding hose | no | 0 | 0 |  |
| Kind of item | `hose-fitting-kind` | single choice | — | Hose clamp, Camlock coupling, Air quick coupler, Hydraulic fitting, Hose barb | no | 0 | 0 |  |
| Kind of tubing | `tubing-kind` | single choice | — | Clear PVC tubing, Polyurethane air tubing, Silicone tubing, PTFE tubing, Copper tube | no | 0 | 0 |  |
| Kind of fitting | `steel-fitting-kind` | single choice | — | Weld elbow, Weld tee, Reducer, Flange, Nipple & running nipple, Cap | no | 0 | 0 |  |
| Shape | `bar-kind` | single choice | — | Round bar, Hex bar, Square bar, Flat bar | no | 0 | 0 |  |
| Shape | `metal-profile-kind` | single choice | — | Round tube, Square & rectangular tube, Angle, Channel & T-profile | no | 0 | 0 |  |
| Wire, foil or mesh | `metal-wire-kind` | single choice | — | Wire, Foil & strip, Woven mesh | no | 0 | 0 |  |
| Plastic | `engineering-plastic-kind` | single choice | — | Polyamide (caprolon), PTFE, Polypropylene, Polyethylene (HDPE), Acetal (POM) | no | 0 | 0 |  |
| Kind of item | `rubber-stock-kind` | single choice | — | Rubber sheet, Rubber cord, Foam rubber | no | 0 | 0 |  |
| Ring or kit | `o-ring-kind` | single choice | — | O-ring, O-ring kit | no | 0 | 0 |  |
| Kind of gasket | `gasket-kind` | single choice | — | Flange gasket, Spiral wound gasket, Gasket sheet, Gasket maker (liquid) | no | 0 | 0 |  |
| Kind of seal | `oil-seal-kind` | single choice | — | Rotary shaft seal, Hydraulic cup & seal, V-ring | no | 0 | 0 |  |
| Packing or cord | `packing-kind` | single choice | — | Gland packing, Sealing cord & tape | no | 0 | 0 |  |
| Kind of oil | `oil-kind` | single choice | — | Hydraulic oil, Gear oil, Compressor oil, Engine oil, Two-stroke & chain oil, Cutting fluid | no | 0 | 0 |  |
| Kind of grease | `grease-kind` | single choice | — | Lithium grease, High-temperature grease, Graphite grease, Copper & anti-seize paste, Silicone grease | no | 0 | 0 |  |
| Kind of spray | `lubricant-spray-kind` | single choice | — | Penetrating oil, Silicone spray, Chain lube, Dry PTFE lube | no | 0 | 0 |  |
| Kind of item | `lubrication-tool-kind` | single choice | — | Grease gun, Oil can, Oil transfer pump, Grease nipple | no | 0 | 0 |  |
| Kind of caster | `caster-kind` | single choice | — | Swivel caster, Fixed caster, Swivel caster with brake, Wheel | no | 0 | 0 |  |
| Kind of latch | `latch-kind` | single choice | — | Toggle latch, Cam lock, Spring plunger & index pin, Magnetic catch | no | 0 | 0 |  |
| Kind of magnet | `magnet-kind` | single choice | — | Neodymium magnet, Ferrite magnet, Magnetic base, Pot magnet with hook | no | 0 | 0 |  |
| Kind of handle | `machine-handle-kind` | single choice | — | Star knob, Ball knob, Handwheel, Machine pull handle | no | 0 | 0 |  |
| Kind of device | `contactor-kind` | single choice | — | Contactor, Magnetic starter, Motor protection breaker, Thermal overload relay | no | 0 | 0 |  |
| Drive or soft starter | `drive-kind` | single choice | — | Variable frequency drive, Soft starter | no | 0 | 0 |  |
| Kind of relay | `relay-kind` | single choice | — | Control relay, Time relay & timer, Phase monitoring relay, Solid state relay | no | 0 | 0 |  |
| Kind of device | `control-device-kind` | single choice | — | Push button, Emergency stop, Pilot light, Selector switch, Limit switch, Control station (enclosure) | no | 0 | 0 |  |
| Kind of sensor | `sensor-kind` | single choice | — | Inductive, Capacitive, Photoelectric, Magnetic (reed) | no | 0 | 0 |  |
| Kind of transformer | `transformer-kind` | single choice | — | Control & step-down transformer, Current transformer, Autotransformer (variac) | no | 0 | 0 |  |
| Kind of item | `industrial-plug-kind` | single choice | — | Plug, Wall socket, Inline socket, Socket distribution box | no | 0 | 0 |  |
| Kind of valve | `process-valve-kind` | single choice | — | Flanged ball valve, Butterfly valve, Flanged gate valve, Globe valve, Flanged check valve, Safety relief valve | no | 0 | 0 |  |
| Kind of valve | `actuated-valve-kind` | single choice | — | Solenoid valve, Motorised valve, Pneumatic actuated valve | no | 0 | 0 |  |
| Kind of pump | `process-pump-kind` | single choice | — | Centrifugal pump, Diaphragm pump, Gear pump, Dosing pump, Fuel transfer pump, Sludge & slurry pump | no | 0 | 0 |  |
| Kind of meter | `flow-meter-kind` | single choice | — | Water meter, Flow meter, Flow switch | no | 0 | 0 |  |
| Kind of device | `level-sensor-kind` | single choice | — | Float switch, Level sensor, Level control relay | no | 0 | 0 |  |
| Kind of gauge | `gauge-kind` | single choice | — | Pressure gauge, Vacuum & compound gauge, Thermo-manometer, Refrigerant manifold gauge | no | 0 | 0 |  |
| Kind of regulator | `regulator-kind` | single choice | — | Gas cylinder regulator, Air pressure regulator, Filter-regulator-lubricator | no | 0 | 0 |  |
| Kind of device | `temperature-device-kind` | single choice | — | Thermocouple, Resistance sensor (Pt100), Temperature controller, Capillary thermostat | no | 0 | 0 |  |
| Kind of bearing | `bearing-kind` | single choice | — | Ball bearing, Cylindrical roller bearing, Tapered roller bearing, Needle bearing, Thrust bearing, Self-aligning bearing | no | 0 | 0 |  |
| Kind of item | `belt-kind` | single choice | — | V-belt, Poly-V belt, Timing belt, Pulley | no | 0 | 0 |  |
| Kind of item | `chain-drive-kind` | single choice | — | Roller chain, Sprocket, Connecting link | no | 0 | 0 |  |
| Kind of motor | `motor-kind` | single choice | — | Three-phase induction motor, Single-phase motor, Brake motor, DC motor | no | 0 | 0 |  |
| Kind of gearbox | `gearbox-kind` | single choice | — | Worm gearbox, Helical gearbox, Planetary gearbox, Geared motor | no | 0 | 0 |  |
| Kind of coupling | `coupling-kind` | single choice | — | Jaw coupling, Pin & bush coupling, Gear coupling, Rigid coupling | no | 0 | 0 |  |
| Kind of unit | `unit-heater-kind` | single choice | — | Water unit heater, Gas radiant heater, Air curtain | no | 0 | 0 |  |
| Kind of fan | `industrial-fan-kind` | single choice | — | Axial fan, Centrifugal fan, Blower, Explosion-proof fan | no | 0 | 0 |  |
| Refrigerant | `refrigerant-kind` | single choice | — | R410A, R32, R22, R134a, R404A, R600a | no | 0 | 0 |  |
| Kind of part | `hvac-part-kind` | single choice | — | Compressor, Run capacitor, Fan motor, Expansion valve, Filter drier | no | 0 | 0 |  |
| Kind of light | `emergency-light-kind` | single choice | — | Exit sign, Emergency luminaire, Emergency module | no | 0 | 0 |  |
| Kind of item | `abrasive-belt-kind` | single choice | — | Sanding belt, Abrasive roll, Sponge & non-woven pad | no | 0 | 0 |  |
| Kind of item | `grinding-wheel-kind` | single choice | — | Bench grinder wheel, Mounted point, Flap wheel, Wire brush & wheel | no | 0 | 0 |  |
| Kind of item | `polishing-kind` | single choice | — | Polishing paste & compound, Polishing pad, Felt & buffing wheel | no | 0 | 0 |  |
| Kind of item | `tap-die-kind` | single choice | — | Tap, Die, Tap & die set | no | 0 | 0 |  |
| Kind of cutter | `cutter-kind` | single choice | — | Countersink, Step drill, End mill, Router bit, Annular cutter | no | 0 | 0 |  |
| Kind of blade | `blade-kind` | single choice | — | Snap-off blades, Trapezoid blades, Scraper & blade, Industrial knife | no | 0 | 0 |  |
| Kind of instrument | `precision-tool-kind` | single choice | — | Caliper, Micrometer, Dial indicator, Feeler & thread gauge, Depth & height gauge | no | 0 | 0 |  |
| Kind of instrument | `test-instrument-kind` | single choice | — | Infrared thermometer, Probe thermometer, Moisture meter, Thermal camera, Sound level meter, Light meter, Anemometer | no | 0 | 0 |  |
| Kind of tool | `inspection-tool-kind` | single choice | — | Inspection camera, Magnifier, Ultrasonic thickness gauge, Hardness tester | no | 0 | 0 |  |
| Kind of machine | `welder-kind` | single choice | — | Stick (MMA) inverter, MIG/MAG welder, TIG welder, Plasma cutter, Spot welder, Multi-process welder | no | 0 | 0 |  |
| Kind of electrode | `electrode-kind` | single choice | — | Rutile (E6013), Basic (E7018), For stainless steel, For cast iron | no | 0 | 0 |  |
| Kind of wire | `welding-wire-kind` | single choice | — | Copper-coated steel wire, Flux-cored wire, Stainless wire, Aluminium wire, TIG filler rod, Tungsten electrode | no | 0 | 0 |  |
| Kind of torch | `gas-torch-kind` | single choice | — | Cutting torch, Welding torch, Roofing & gas burner, Flashback arrestor | no | 0 | 0 |  |
| Kind of item | `soldering-kind` | single choice | — | Soldering iron, Soldering station, Solder wire, Flux | no | 0 | 0 |  |
| Kind of item | `welding-accessory-kind` | single choice | — | Welding helmet, Welding gloves (gauntlets), Welding apron & jacket, Welding curtain & blanket, Electrode holder & earth clamp, Welding magnet | no | 0 | 0 |  |
| Kind of tool | `torque-tool-kind` | single choice | — | Click torque wrench, Digital torque wrench, Torque screwdriver, Torque multiplier | no | 0 | 0 |  |
| Kind of tool | `non-sparking-tool-kind` | single choice | — | Wrench, Non-sparking hammer, Chisel & scraper | no | 0 | 0 |  |
| Kind of tool | `puller-kind` | single choice | — | Gear & bearing puller, Bolt & stud extractor, Slide hammer | no | 0 | 0 |  |
| Hard hat or bump cap | `hard-hat-kind` | single choice | — | Hard hat, Bump cap, Liner & chin strap | no | 0 | 0 |  |
| Kind of protection | `eye-protection-kind` | single choice | — | Safety glasses, Goggles, Face shield | no | 0 | 0 |  |
| Plugs or muffs | `hearing-protection-kind` | single choice | — | Ear plugs, Ear muffs | no | 0 | 0 |  |
| Kind of respirator | `respirator-kind` | single choice | — | Disposable respirator, Half mask, Full face mask, Filters & cartridges | no | 0 | 0 |  |
| Kind of glove | `glove-kind` | single choice | — | Knitted with PVC dots, Nitrile coated, Latex coated, Leather, Cut-resistant, Disposable nitrile, Dielectric | no | 0 | 0 |  |
| Kind of garment | `workwear-kind` | single choice | — | Work suit, Overalls, Work jacket, Work trousers, Hi-vis vest, Rainwear | no | 0 | 0 |  |
| Kind of footwear | `safety-footwear-kind` | single choice | — | Safety boots, Safety shoes, Rubber boots, Dielectric boots | no | 0 | 0 |  |
| Kind of item | `fall-protection-kind` | single choice | — | Safety harness, Lanyard, Fall arrester, Safety belt | no | 0 | 0 |  |
| Kind of item | `first-aid-kind` | single choice | — | First aid kit, Eye wash, Burn care | no | 0 | 0 |  |
| Kind of filter | `hvac-filter-kind` | single choice | — | Panel filter, Bag (pocket) filter, Filter media roll, HEPA filter, Carbon filter | no | 0 | 0 |  |
| Filter or element | `air-line-filter-kind` | single choice | — | In-line filter, Filter element | no | 0 | 0 |  |
| Kind of filter | `liquid-filter-kind` | single choice | — | Filter bag, Industrial filter cartridge, Filter housing, Oil & fuel filter | no | 0 | 0 |  |
| Kind of mat | `entrance-mat-kind` | single choice | — | Scraper mat, Textile mat, Rubber mat, Modular grille | no | 0 | 0 |  |
| Kind of item | `traffic-item-kind` | single choice | — | Traffic cone, Road barrier, Speed bump, Parking wheel stop, Traffic mirror, Barrier & warning tape | no | 0 | 0 |  |
| Kind of item | `spill-kind` | single choice | — | Absorbent pads & rolls, Spill kit, Absorbent granules | no | 0 | 0 |  |
| Kind of tape | `marking-tape-kind` | single choice | — | Floor marking tape, Anti-slip tape | no | 0 | 0 |  |
| Kind of sign | `safety-sign-kind` | single choice | — | Prohibition, Warning, Mandatory, Evacuation & first aid, Fire safety | no | 0 | 0 |  |
| Kind of item | `label-tag-kind` | single choice | — | Information plate, Labels & stickers, Tags & markers | no | 0 | 0 |  |
| Kind of item | `paper-kind` | single choice | — | Copy paper, Notebook & pad, Sticky notes | no | 0 | 0 |  |
| Kind of item | `writing-kind` | single choice | — | Pen, Pencil, Permanent marker, Paint marker, Marking crayon & chalk | no | 0 | 0 |  |
| Kind of item | `office-accessory-kind` | single choice | — | Files & folders, Stapler & punch, Clipboard, Desk organiser | no | 0 | 0 |  |
| Kind of item | `urinal-kind` | single choice | — | Urinal, Urinal flush valve, Toilet flush valve | no | 0 | 0 |  |
| Kind of truck | `hand-truck-kind` | single choice | — | Two-wheel hand truck, Convertible hand truck, Stair-climbing truck | no | 0 | 0 |  |
| Kind of trolley | `trolley-kind` | single choice | — | Platform trolley, Shelf trolley, Furniture dolly | no | 0 | 0 |  |
| Kind of machine | `pallet-truck-kind` | single choice | — | Hand pallet truck, Electric pallet truck, Manual stacker, Lift table | no | 0 | 0 |  |
| Kind of container | `container-kind` | single choice | — | Stacking bin, Crate, Drum & barrel, IBC tank | no | 0 | 0 |  |
| Kind of hoist | `hoist-kind` | single choice | — | Manual chain hoist, Lever hoist, Electric hoist, Mini electric hoist | no | 0 | 0 |  |
| Kind of winch | `winch-kind` | single choice | — | Hand winch, Electric winch, Cable puller (come-along) | no | 0 | 0 |  |
| Kind of item | `lifting-accessory-kind` | single choice | — | Plate clamp, Beam clamp, Beam trolley, Lifting magnet | no | 0 | 0 |  |
| Kind of chain | `chain-kind` | single choice | — | Link chain, Lifting chain (grade 80), Decorative chain | no | 0 | 0 |  |
| Kind of rope | `rope-kind` | single choice | — | Polypropylene rope, Polyamide (nylon) rope, Polyester rope, Jute & sisal rope, Cotton cord | no | 0 | 0 |  |
| Kind of sling | `sling-kind` | single choice | — | Webbing sling, Round sling, Chain sling, Wire rope sling | no | 0 | 0 |  |
| Kind of item | `rigging-kind` | single choice | — | Shackle, Lifting hook, Wire rope clip, Thimble, Turnbuckle, Carabiner | no | 0 | 0 |  |
| Kind of film | `packaging-film-kind` | single choice | — | Stretch film, Bubble wrap, Protective film, Polyethylene packaging film | no | 0 | 0 |  |
| Kind of tape | `packing-tape-kind` | single choice | — | Packing tape, Duct tape, Double-sided tape, Aluminium tape | no | 0 | 0 |  |
| Kind of item | `box-sack-kind` | single choice | — | Cardboard box, Woven PP sack, Rubble bag, Bulk bag (big bag), Mailing bag | no | 0 | 0 |  |
| Kind of item | `strapping-kind` | single choice | — | PP strapping, PET strapping, Steel strapping, Seals & buckles, Tensioner & sealer, Tape & film dispenser | no | 0 | 0 |  |
| Kind of shelving | `shelving-kind` | single choice | — | Metal shelving unit, Pallet racking, Cantilever racking, Wall shelving system | no | 0 | 0 |  |
| Kind of item | `workbench-kind` | single choice | — | Workbench, Workbench with drawers, Folding workbench, Pegboard tool wall | no | 0 | 0 |  |
| Kind of cabinet | `cabinet-kind` | single choice | — | Tool cabinet, Tool trolley (roller cabinet), Metal cupboard, Small parts cabinet, Flammables cabinet | no | 0 | 0 |  |
| Kind of appliance | `cooker-kind` | single choice | — | Cooker (stove), Hob, Built-in oven, Tabletop cooker | no | 0 | 0 |  |
| Kind of hood | `hood-kind` | single choice | — | Chimney (wall) hood, Built-in hood, Flat hood, Island hood | no | 0 | 0 |  |
| Kind of appliance | `fridge-kind` | single choice | — | Fridge freezer, Single-door fridge, Side-by-side, Chest freezer, Upright freezer | no | 0 | 0 |  |
| Kind of machine | `washing-machine-kind` | single choice | — | Front-loading washer, Top-loading washer, Semi-automatic (twin tub), Washer dryer, Tumble dryer | no | 0 | 0 |  |
| Kind of appliance | `small-appliance-kind` | single choice | — | Electric kettle, Multicooker, Blender & mixer, Meat grinder, Toaster & sandwich maker, Coffee maker, Food processor, Air fryer | no | 0 | 0 |  |
| Kind of vacuum | `vacuum-kind` | single choice | — | With dust bag, Bagless (cyclone), Stick & handheld, Robot vacuum, Washing vacuum | no | 0 | 0 |  |
| Kind of appliance | `iron-kind` | single choice | — | Steam iron, Steam station, Garment steamer | no | 0 | 0 |  |
| Kind of product | `cleaner-kind` | single choice | — | All-purpose cleaner, Dishwashing liquid, Laundry detergent, Glass cleaner, Bathroom & toilet cleaner, Floor cleaner, Degreaser, Disinfectant & bleach | no | 0 | 0 |  |
| Kind of product | `industrial-cleaner-kind` | single choice | — | Cement & lime remover, Facade & paving cleaner, Hand cleaner paste, Mould remover | no | 0 | 0 |  |
| Kind of tool | `cleaning-tool-kind` | single choice | — | Mop & mop set, Broom & dustpan, Bucket, Cloths & sponges, Scrub brush, Squeegee & window wiper, Household gloves, Janitorial cart | no | 0 | 0 |  |
| Kind of item | `restroom-kind` | single choice | — | Toilet paper, Paper towels & napkins, Liquid soap & sanitiser, Paper & soap dispenser, Hand dryer, Air freshener | no | 0 | 0 |  |
| Kind of item | `waste-kind` | single choice | — | Pedal & kitchen bin, Outdoor bin & wheelie bin, Recycling bin, Bin bags | no | 0 | 0 |  |
| Kind of device | `smart-switch-kind` | single choice | — | Smart switch, Smart plug, Smart relay module, Curtain & blind motor | no | 0 | 0 |  |
| Kind of device | `smart-hub-kind` | single choice | — | Hub (gateway), Smart speaker, Smart display & control panel, Universal IR remote | no | 0 | 0 |  |
| Kind of sensor | `smart-sensor-kind` | single choice | — | Door & window sensor, Smart motion sensor, Water leak sensor, Temperature & humidity sensor, Leak protection kit (with valves) | no | 0 | 0 |  |
| Kind of item | `storage-box-kind` | single choice | — | Plastic box with lid, Vacuum storage bag, Basket, Drawer unit, Tool box & organiser | no | 0 | 0 |  |
| Kind of item | `closet-kind` | single choice | — | Wardrobe system, Clothes rail, Shoe rack, Hangers | no | 0 | 0 |  |
| Kind of item | `wall-storage-kind` | single choice | — | Wall shelf & bracket, Tool & garden rack, Bike hook & rack, Ceiling storage rack | no | 0 | 0 |  |
| Kind of item | `laundry-storage-kind` | single choice | — | Clothes drying rack, Laundry basket, Ironing board | no | 0 | 0 |  |
| Kind of furniture | `home-furniture-kind` | single choice | — | Sofa & armchair, Bed & mattress, Wardrobe, Chest of drawers, TV stand, Bookcase & shelving | no | 0 | 0 |  |
| Kind of furniture | `table-chair-kind` | single choice | — | Dining table, Coffee table, Chair & stool, Desk, Office chair | no | 0 | 0 |  |
| Kind of item | `wall-decor-kind` | single choice | — | Wall & floor mirror, Picture & photo frame, Wall clock, Wall sticker & mural | no | 0 | 0 |  |
| Kind of item | `home-textile-kind` | single choice | — | Cushion & pillow, Blanket & throw, Bedding set, Tablecloth, Towel | no | 0 | 0 |  |
| Kind of item | `decoration-kind` | single choice | — | Vase, Candle & holder, Artificial plant & flowers, Ornament & figurine | no | 0 | 0 |  |
| Kind of blind | `blind-kind` | single choice | — | Roller blind, Day & night (zebra) blind, Horizontal (venetian) blind, Vertical blind, Pleated blind, Roman blind | no | 0 | 0 |  |
| Kind of curtain | `curtain-kind` | single choice | — | Curtain, Net curtain (tulle), Curtain set, Kitchen curtain | no | 0 | 0 |  |
| Kind of item | `curtain-rail-kind` | single choice | — | Curtain rod, Ceiling track, Motorised track, Hooks, rings & tiebacks | no | 0 | 0 |  |
| Kind of tree | `tree-kind` | single choice | — | PVC tree, Cast (PE) tree, Snowy tree, Tree stand | no | 0 | 0 |  |
| Kind of decoration | `tree-decoration-kind` | single choice | — | Baubles, Tinsel, Tree topper, Decoration set | no | 0 | 0 |  |
| Kind of lights | `festive-light-kind` | single choice | — | String lights, Curtain lights, Net lights, Icicle & fringe lights, Light figure & motif | no | 0 | 0 |  |
| Kind of item | `party-kind` | single choice | — | Gift wrap & bags, Balloons, Costumes & masks, Sparklers & party poppers, Wreaths, garlands & window décor | no | 0 | 0 |  |
| Kind of tool | `digging-tool-kind` | single choice | — | Shovel & spade, Garden fork, Rake, Hoe & mattock (ketmen), Hand trowel & weeder, Replacement handle | no | 0 | 0 |  |
| Kind of tool | `pruning-tool-kind` | single choice | — | Pruner (secateurs), Loppers, Hedge shears, Pruning saw, Sickle & scythe, Axe & hatchet | no | 0 | 0 |  |
| Kind of seeds | `seed-kind` | single choice | — | Vegetable seeds, Flower seeds, Lawn seed, Bulbs & tubers, Herb seeds | no | 0 | 0 |  |
| Kind of plant | `plant-kind` | single choice | — | Fruit tree, Ornamental tree & conifer, Shrub & rose, Vegetable seedlings, Houseplant | no | 0 | 0 |  |
| Kind of product | `soil-kind` | single choice | — | Potting soil, Peat & compost, Mulch & bark, Expanded clay & drainage | no | 0 | 0 |  |
| Kind of fertiliser | `fertiliser-kind` | single choice | — | Mineral (NPK), Organic, Nitrogen (urea, saltpetre), Growth stimulant | no | 0 | 0 |  |
| Kind of product | `pest-control-kind` | single choice | — | Insecticide, Fungicide, Herbicide (weed killer), Rodent control, Garden sprayer | no | 0 | 0 |  |
| Kind of item | `pot-kind` | single choice | — | Flower pot, Planter & window box, Seed tray & cassette, Greenhouse film & fleece, Plant support & ties | no | 0 | 0 |  |
| Kind of furniture | `garden-furniture-kind` | single choice | — | Garden furniture set, Garden chair & lounger, Garden table, Garden bench, Tapchan (garden daybed) | no | 0 | 0 |  |
| Kind of grill | `grill-kind` | single choice | — | Mangal (charcoal barbecue), Kettle & charcoal grill, Gas grill, Electric grill, Smoker, Kazan & outdoor stove | no | 0 | 0 |  |
| Kind of item | `grill-accessory-kind` | single choice | — | Charcoal & briquettes, Firelighters & lighter fluid, Skewers & grill grates, Grill tools & covers | no | 0 | 0 |  |
| Kind of shade | `shade-kind` | single choice | — | Patio umbrella, Shade sail & net, Pop-up canopy | no | 0 | 0 |  |
| Kind of item | `swing-kind` | single choice | — | Hammock, Garden swing, Kids' play set & sandpit, Paddling & frame pool | no | 0 | 0 |  |
| Kind of item | `camping-kind` | single choice | — | Tent, Folding chair & table, Cool box & bag, Camping stove & gas cartridge | no | 0 | 0 |  |
| Kind of generator | `generator-kind` | single choice | — | Petrol generator, Diesel generator, Gas & dual-fuel generator, Portable power station | no | 0 | 0 |  |
| Kind of mower | `mower-kind` | single choice | — | Rotary mower, Self-propelled mower, Robot mower, Ride-on mower | no | 0 | 0 |  |
| Kind of machine | `trimmer-kind` | single choice | — | Grass trimmer, Brush cutter, Hedge trimmer, Trimmer line & heads | no | 0 | 0 |  |
| Saw or part | `chainsaw-kind` | single choice | — | Petrol chainsaw, Electric chainsaw, Saw chain & bar | no | 0 | 0 |  |
| Kind of machine | `cultivator-kind` | single choice | — | Cultivator, Walk-behind tractor (motoblock), Attachment (plough, trailer), Earth auger | no | 0 | 0 |  |
| Kind of building | `shed-kind` | single choice | — | Garden shed, Garden house & cabin, Outdoor toilet, Outdoor storage box | no | 0 | 0 |  |
| Kind of structure | `gazebo-kind` | single choice | — | Gazebo, Pergola & arch, Trellis | no | 0 | 0 |  |
| Kind of greenhouse | `greenhouse-kind` | single choice | — | Arched greenhouse, Gable greenhouse, Cold frame & mini greenhouse | no | 0 | 0 |  |
| Kind of awning | `awning-kind` | single choice | — | Retractable awning, Door canopy | no | 0 | 0 |  |
| Kind of tool | `snow-tool-kind` | single choice | — | Snow shovel, Snow pusher & scraper, Ice chopper, Roof snow rake | no | 0 | 0 |  |
| Kind of product | `de-icer-kind` | single choice | — | Rock salt, De-icing reagent, Grit & sand, De-icer spray | no | 0 | 0 |  |

## P2 Material & composition

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Material | `material` | single choice | — | Steel, Stainless steel, Cast iron, Aluminium, Brass, Bronze, PP-R polypropylene, Polypropylene (PP), Polyethylene (PE), PVC, ABS plastic, Rubber, Concrete, Natural stone, Marble, Granite, Travertine, Limestone, Gypsum, Cement, Fibre cement, Ceramic, Porcelain stoneware, Glass, Solid wood, MDF, Stone (mineral) wool, Extruded polystyrene (XPS), Polyurethane, Bitumen, Fibreglass, Polymer, Acrylic, Artificial stone (composite), Zinc alloy (silumin), Paper, Wool, Nylon (polyamide), Polyester, Cork, Foam rubber, Natural bristle, Polystyrene, Wood-plastic composite (WPC), Chipboard (laminated), Quartz (engineered stone), Copper, High-speed steel (HSS), Carbide, Bimetal, Microfibre, Cotton, Linen, Bamboo, Rattan (artificial), Polycarbonate | yes | 28 | 26 |  |
| Steel grade | `material-grade` | single choice | — | St3, 25G2S, 35GS, AISI 201, AISI 304, AISI 430 | yes | 4 | 3 |  |
| Composition | `composition` | single choice | — | Unreinforced, Reinforced, Fibreglass-reinforced, Aluminium-reinforced | no | 2 | 1 |  |
| Mineral additives | `cement-additives` | single choice | — | None (D0), Up to 5% (D5), Up to 20% (D20) | no | 1 | 1 | Share of mineral additives as GOST 10178 marks it (D0 is none). |
| Coating | `coating` | single choice | — | Uncoated, Galvanized, Hot-dip galvanized, Polymer-coated, Powder-coated, Painted, Chrome-plated, Nickel-plated, Anodized, Phosphated (black) | no | 10 | 8 |  |
| Finish | `finish` | single choice | — | Matte, Semi-matte, Satin, Semi-gloss, Glossy, Polished, Lappato (semi-polished), Textured, Brushed | no | 9 | 9 |  |
| Colour | `color` | single choice | — | White, Black, Grey, Beige, Brown, Red, Terracotta, Yellow, Orange, Green, Blue, Silver, Gold, Transparent, Natural, Multicolour | yes | 32 | 32 |  |
| Wood species | `wood-species` | single choice | — | Pine, Spruce, Larch, Birch, Oak, Beech, Ash, Poplar, Walnut | yes | 6 | 6 |  |
| Treatment | `wood-treatment` | single choice | — | Untreated, Antiseptic-treated, Fire-retardant treated, Heat-treated (thermowood), Pressure-treated | no | 4 | 4 |  |
| Base | `paint-base` | single choice | — | Acrylic (water-based), Latex (water-based), PVA (water-based), Alkyd, Oil, Epoxy, Polyurethane, Silicone, Silicate, Nitrocellulose | no | 5 | 5 |  |
| Chemistry | `battery-chemistry` | single choice | — | Alkaline, Lithium, NiMH, Lithium-ion, AGM, Gel, LiFePO₄ | no | 0 | 0 |  |
| Fuel | `fuel-type` | single choice | — | Natural gas, Bottled gas (LPG), Electricity, Solid fuel (wood, coal), Diesel, Petrol, Charcoal | no | 0 | 0 |  |
| Glazing | `glass-unit` | single choice | — | Double glazing (one chamber), Triple glazing (two chambers), Energy-saving | no | 0 | 0 |  |
| Glass | `door-glazing` | single choice | — | Solid (no glass), With glass | no | 0 | 0 |  |
| Seal material | `seal-material` | single choice | — | NBR (oil-resistant rubber), FKM (Viton), EPDM, Silicone, PTFE, Paronite, Graphite | no | 0 | 0 |  |

## P3 Application & usage

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Application | `application` | multiple choice | — | General construction, Concrete work, Masonry, Plastering, Floor screed, Foundation, Load-bearing structures, Floor, Wall, Ceiling, Facade, Roofing, Insulation, Waterproofing, Paving, Landscaping, Fencing | no | 16 | 8 |  |
| Where it is used | `installation-location` | single choice | — | Indoor, Outdoor, Indoor and outdoor, Underground | no | 11 | 11 |  |
| Project type | `project-type` | multiple choice | — | Residential, Commercial, Industrial, Public buildings, Infrastructure, Agricultural | no | 1 | 0 |  |
| Conditions of use | `use-environment` | multiple choice | — | General purpose, Wet and humid rooms, High foot traffic | no | 4 | 3 |  |
| Installation method | `installation-method` | multiple choice | — | Adhesive, Mechanical fastening, Click lock, Floating, Nail-down, Torch-applied, Self-adhesive | no | 6 | 3 |  |
| Suitable surfaces | `surface-compatibility` | multiple choice | — | Concrete, Plaster, Drywall, Brick, Wood, Metal, Tile, Glass, Plastic | no | 10 | 8 |  |
| Medium | `fluid-compatibility` | multiple choice | — | Cold water, Hot water, Drinking water, Heating systems, Waste water, Gas, Compressed air, Oil & fuel | no | 6 | 4 |  |
| Application method | `application-method` | multiple choice | — | Brush, Roller, Spray, Gun, Straw applicator | no | 4 | 1 |  |
| Battery platform | `battery-platform` | text | — | — | no | 5 | 0 | The maker's battery system the tool works with. |
| Connection | `smart-protocol` | single choice | — | Wi-Fi, Zigbee, Bluetooth | no | 0 | 0 |  |
| Season | `season` | single choice | — | Summer, Winter (insulated), All-season | no | 0 | 0 |  |
| Installation | `appliance-installation` | single choice | — | Freestanding, Built-in | no | 0 | 0 |  |
| Light control | `light-control` | single choice | — | Sheer, Translucent, Dim-out, Blackout | no | 0 | 0 |  |

## P4 Performance & properties

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Compressive strength | `compressive-strength` | number | MPa | — | no | 2 | 1 |  |
| Strength grade | `masonry-grade` | single choice | — | M75, M100, M125, M150, M175, M200, M250, M300 | no | 2 | 2 | Brick and block strength grade as GOST 530 names it. |
| Frost resistance grade | `frost-resistance` | single choice | — | F25, F35, F50, F75, F100, F150, F200, F300 | no | 4 | 4 | Freeze-thaw cycles the product withstands (F grade). |
| Frost resistant | `frost-resistant` | yes/no | — | — | no | 2 | 1 | Yes when the maker states the product is frost resistant. |
| Moisture resistant | `moisture-resistant` | yes/no | — | — | no | 3 | 3 |  |
| Workability (slump class) | `slump-class` | single choice | — | P1, P2, P3, P4, P5 | no | 1 | 1 | Workability class of a concrete mix as GOST 7473 names it. |
| Tile adhesive class (EN 12004) | `adhesive-class` | single choice | — | C1, C1T, C1TE, C2, C2T, C2TE, C2TE S1 | no | 1 | 1 |  |
| Grout class (EN 13888) | `grout-class` | single choice | — | CG1, CG2, CG2WA, RG (epoxy) | no | 1 | 1 |  |
| Water absorption | `water-absorption` | number | % | — | no | 2 | 0 |  |
| Density | `density` | number | kg/m³ | — | no | 4 | 2 |  |
| Thermal conductivity | `thermal-conductivity` | number | W/(m·K) | — | no | 2 | 0 |  |
| Initial setting time | `setting-time` | number | min | — | no | 2 | 0 |  |
| Slip resistance | `slip-resistance` | single choice | — | R9, R10, R11, R12, R13 | no | 1 | 1 |  |
| Abrasion resistance (PEI) | `pei-class` | single choice | — | PEI I, PEI II, PEI III, PEI IV, PEI V | no | 1 | 1 |  |
| Wear class (AC) | `wear-class` | single choice | — | AC3, AC4, AC5, AC6 | no | 1 | 1 |  |
| Use class | `use-class` | single choice | — | Class 21, Class 22, Class 23, Class 31, Class 32, Class 33, Class 34 | no | 3 | 3 | Use class of laminate or resilient flooring (EN 13329, ISO 10874): 2x homes, 3x commercial. |
| Wet scrub resistance (EN 13300) | `wet-scrub-class` | single choice | — | Class 1, Class 2, Class 3, Class 4, Class 5 | no | 1 | 1 | Class 1 is the most washable. |
| Formaldehyde emission class | `emission-class` | single choice | — | E0.5, E1, E2 | no | 2 | 2 |  |
| Suits underfloor heating | `underfloor-heating` | yes/no | — | — | no | 3 | 3 |  |
| Coverage | `coverage` | number | m²/L | — | no | 3 | 0 | Area one litre covers in one coat. |
| Drying time | `drying-time` | number | h | — | no | 6 | 0 | Until dry to the touch at 20 °C. |
| Recoat time | `recoat-time` | number | h | — | no | 1 | 0 |  |
| Tintable | `tintable` | yes/no | — | — | no | 1 | 1 |  |
| Lowest application temperature | `min-application-temperature` | number | °C | — | no | 5 | 2 |  |
| Highest operating temperature | `max-temperature` | number | °C | — | no | 8 | 4 |  |
| Ingress protection (IP) | `ip-rating` | single choice | — | IP20, IP44, IP54, IP55, IP65, IP66, IP67, IP68 | no | 3 | 3 |  |
| Breaking capacity | `breaking-capacity` | single choice | — | 4.5 kA, 6 kA, 10 kA | no | 1 | 1 |  |
| Impact energy | `impact-energy` | number | J | — | no | 1 | 1 |  |
| Maximum torque | `torque` | number | N·m | — | no | 1 | 1 |  |
| No-load speed | `speed` | number | rpm | — | no | 3 | 0 |  |
| Maximum head | `head` | number | m | — | no | 1 | 1 |  |
| Accuracy (±) | `accuracy` | number | mm | — | no | 1 | 0 | The error at 10 m for a laser, or across the whole range for a distance meter. |
| Grit | `grit` | single choice | — | P40, P60, P80, P100, P120, P180, P240 | no | 2 | 2 |  |
| Burglary resistance class | `lock-class` | single choice | — | Class 1, Class 2, Class 3, Class 4 | no | 0 | 0 |  |
| Inverter | `inverter` | yes/no | — | — | no | 0 | 0 |  |
| Energy class | `energy-class` | single choice | — | A+++, A++, A+, A, B | no | 0 | 0 |  |
| Noise level | `noise-level` | number | dB | — | no | 0 | 0 |  |
| Dimmable | `dimmable` | yes/no | — | — | no | 0 | 0 |  |
| Remote control | `remote-control` | yes/no | — | — | no | 0 | 0 |  |
| Soft close | `soft-close` | yes/no | — | — | no | 0 | 0 |  |
| Motion sensor | `motion-sensor` | yes/no | — | — | no | 0 | 0 |  |
| Profile chambers | `profile-chambers` | single choice | — | 3 chambers, 4 chambers, 5 chambers, 6 chambers, 7 chambers | no | 0 | 0 |  |
| With lighting | `backlit` | yes/no | — | — | no | 0 | 0 |  |
| Property class | `property-class` | single choice | — | 4.8, 5.8, 8.8, 10.9, 12.9, A2 (stainless), A4 (acid-resistant) | no | 0 | 0 |  |
| Oil-resistant | `oil-resistant` | yes/no | — | — | no | 0 | 0 |  |
| NLGI grade | `nlgi-grade` | single choice | — | NLGI 0, NLGI 1, NLGI 2, NLGI 3 | no | 0 | 0 |  |
| Viscosity grade | `viscosity-grade` | single choice | — | ISO VG 32, ISO VG 46, ISO VG 68, ISO VG 100, ISO VG 150, ISO VG 220, SAE 5W-30, SAE 10W-40, SAE 15W-40, SAE 80W-90 | no | 0 | 0 |  |
| Duty cycle | `duty-cycle` | number | % | — | no | 0 | 0 |  |
| Auto-darkening | `auto-darkening` | yes/no | — | — | no | 0 | 0 |  |
| Protection class | `respirator-class` | single choice | — | FFP1, FFP2, FFP3 | no | 0 | 0 |  |
| Noise reduction (SNR) | `noise-reduction` | number | dB | — | no | 0 | 0 |  |
| Protective toe cap | `steel-toe` | yes/no | — | — | no | 0 | 0 |  |
| Filter class | `filter-class` | single choice | — | G3, G4, M5, M6, F7, F8, F9, H13, H14 | no | 0 | 0 |  |
| Photoluminescent | `glow-in-dark` | yes/no | — | — | no | 0 | 0 |  |
| No Frost | `no-frost` | yes/no | — | — | no | 0 | 0 |  |

## P5 Technical classification & specifications

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Length | `length` | number | mm | — | no | 34 | 20 |  |
| Width | `width` | number | mm | — | no | 34 | 19 |  |
| Height | `height` | number | mm | — | no | 13 | 8 |  |
| Thickness | `thickness` | number | mm | — | no | 23 | 21 |  |
| Diameter | `diameter` | number | mm | — | no | 7 | 7 |  |
| Outside diameter | `outside-diameter` | number | mm | — | no | 7 | 7 |  |
| Nominal diameter (DN) | `nominal-diameter` | number | mm | — | no | 2 | 2 |  |
| Wall thickness | `wall-thickness` | number | mm | — | no | 3 | 2 |  |
| Piece length | `piece-length` | number | m | — | no | 11 | 9 | Length of one bar, pipe, board or profile. |
| Length in roll or coil | `roll-length` | number | m | — | no | 11 | 3 |  |
| Mesh size | `mesh-size` | number | mm | — | no | 1 | 1 | Side of one square opening. |
| Wear layer | `wear-layer` | number | mm | — | no | 1 | 1 |  |
| Bevelled edges | `bevelled-edge` | yes/no | — | — | no | 1 | 1 |  |
| Fraction | `fraction` | single choice | — | 0–2 mm, 0–5 mm, 5–10 mm, 5–20 mm, 10–20 mm, 20–40 mm, 40–70 mm | no | 1 | 1 |  |
| Thread size | `thread-size` | single choice | — | G 1/4", G 3/8", G 1/2", G 3/4", G 1", G 1 1/4", G 1 1/2", G 2" | no | 5 | 5 | Pipe thread size (G series, ISO 228). |
| Connection | `connection-type` | single choice | — | Threaded, Socket fusion (welded), Press fit, Compression, Push fit, Socket with seal, Flanged | no | 2 | 2 |  |
| Nominal pressure (PN) | `pressure-rating` | number | bar | — | no | 4 | 3 |  |
| Maximum flow | `flow-rate` | number | L/min | — | no | 4 | 3 |  |
| Voltage | `voltage` | number | V | — | no | 9 | 5 |  |
| Rated current | `current` | number | A | — | no | 5 | 1 |  |
| Power | `power` | number | W | — | no | 9 | 8 |  |
| Phases | `phase` | single choice | — | Single-phase, Three-phase | no | 4 | 4 |  |
| Conductor cross-section | `cross-section` | number | mm² | — | no | 3 | 2 |  |
| Number of cores | `conductors` | single choice | — | 1, 2, 3, 4, 5 | no | 1 | 1 |  |
| Conductor material | `conductor-material` | single choice | — | Copper, Aluminium, Copper-clad aluminium (CCA) | no | 2 | 2 |  |
| Conductor | `conductor-type` | single choice | — | Solid, Stranded (flexible) | no | 1 | 1 |  |
| Insulation | `insulation-type` | single choice | — | PVC, Cross-linked polyethylene (XLPE), Rubber, Silicone | no | 1 | 1 |  |
| Poles | `poles` | single choice | — | 1P, 1P+N, 2P, 3P, 3P+N, 4P | no | 1 | 1 |  |
| Tripping curve | `trip-curve` | single choice | — | B, C, D | no | 1 | 1 |  |
| Rated residual current | `residual-current` | single choice | — | 10 mA, 30 mA, 100 mA, 300 mA | no | 1 | 1 |  |
| RCD type | `rcd-type` | single choice | — | AC, A, B | no | 1 | 1 |  |
| Number of gangs | `gangs` | single choice | — | 1, 2, 3, 4, 5, 6 | no | 2 | 2 |  |
| Earth contact | `grounding` | yes/no | — | — | no | 2 | 2 |  |
| Mounting | `mounting-type` | single choice | — | Flush (concealed), Surface, DIN rail, Wall-mounted, Floor-standing, Ceiling | no | 9 | 8 |  |
| Outlet | `toilet-outlet` | single choice | — | Horizontal, Oblique, Vertical | no | 1 | 1 |  |
| Number of bowls | `bowls` | single choice | — | 1, 1.5, 2 | no | 1 | 1 |  |
| Cable category | `cable-category` | single choice | — | Cat 5e, Cat 6, Cat 6A | no | 1 | 1 |  |
| DIN modules | `din-modules` | single choice | — | 4, 6, 8, 12, 18, 24, 36, 48 | no | 1 | 1 |  |
| Cord length | `cord-length` | number | m | — | no | 1 | 1 |  |
| Disc or blade diameter | `disc-diameter` | number | mm | — | no | 4 | 4 |  |
| Maximum cutting depth | `cutting-depth` | number | mm | — | no | 1 | 1 |  |
| Measuring range | `measuring-range` | number | m | — | no | 1 | 1 |  |
| Wrench size | `jaw-size` | number | mm | — | no | 1 | 1 |  |
| Maximum load | `load-capacity` | number | kg | — | no | 1 | 1 |  |
| Number of steps | `steps` | single choice | — | 3, 4, 5, 6, 7, 8, 10, 12 | no | 1 | 1 |  |
| Battery capacity | `battery-capacity` | number | Ah | — | no | 6 | 1 |  |
| Weight | `unit-weight` | number | kg | — | no | 10 | 2 | Weight of one item. |
| Package weight | `package-weight` | number | kg | — | no | 12 | 8 |  |
| Volume | `volume` | number | L | — | no | 9 | 7 | Volume of the contents. |
| Capacity | `capacity` | number | L | — | no | 6 | 5 | How much a tank or container holds. |
| Area per package | `coverage-per-package` | number | m² | — | no | 10 | 2 |  |
| Moisture content | `moisture-content` | number | % | — | no | 3 | 3 |  |
| Packaging | `packaging-type` | single choice | — | Bag, Big bag, Bulk, Pallet, Bundle, Coil, Bucket, Can, Cartridge | no | 12 | 3 |  |
| Lumber grade | `lumber-grade` | single choice | — | Select, Grade 1, Grade 2, Grade 3, Grade 4 | no | 3 | 2 | Grade as GOST 8486 names it. |
| Working height | `working-height` | number | m | — | no | 0 | 0 |  |
| Resolution | `camera-resolution` | single choice | — | 2 MP, 4 MP, 5 MP, 8 MP (4K) | no | 0 | 0 |  |
| Battery size | `battery-size` | single choice | — | AA, AAA, C, D, 9V, CR2032, 18650 | no | 0 | 0 |  |
| Hole centres | `handle-centres` | single choice | — | 64 mm, 96 mm, 128 mm, 160 mm, 192 mm, 224 mm, 256 mm, 320 mm | no | 0 | 0 |  |
| Cylinder length | `cylinder-length` | number | mm | — | no | 0 | 0 |  |
| Heat output | `heat-output` | number | kW | — | no | 0 | 0 |  |
| Size (BTU) | `cooling-capacity` | single choice | — | 7000 BTU, 9000 BTU, 12000 BTU, 18000 BTU, 24000 BTU, 30000 BTU, 36000 BTU | no | 0 | 0 |  |
| Room area up to | `room-area` | number | m² | — | no | 0 | 0 |  |
| Airflow | `airflow` | number | m³/h | — | no | 0 | 0 |  |
| Circuits | `circuits` | single choice | — | Single (heating only), Combi (heating and hot water) | no | 0 | 0 |  |
| Sections | `sections` | single choice | — | 4 sections, 6 sections, 8 sections, 10 sections, 12 sections, 14 sections | no | 0 | 0 |  |
| Centre distance | `centre-distance` | single choice | — | 200 mm, 300 mm, 350 mm, 500 mm | no | 0 | 0 |  |
| Lamp base | `base-type` | single choice | — | E27, E14, GU10, GU5.3, G9, G4, G13, R7s | no | 0 | 0 |  |
| Light colour | `color-temperature` | single choice | — | Warm white (2700–3000 K), Neutral white (4000 K), Cool white (6000–6500 K), Colour (RGB), Adjustable | no | 0 | 0 |  |
| Luminous flux | `luminous-flux` | number | lm | — | no | 0 | 0 |  |
| Number of lamps | `lamp-count` | single choice | — | 1, 2, 3, 4, 5, 6, 8 | no | 0 | 0 |  |
| LEDs per metre | `led-density` | single choice | — | 60 LEDs/m, 120 LEDs/m, 240 LEDs/m | no | 0 | 0 |  |
| Opening side | `opening-side` | single choice | — | Left, Right, Reversible | no | 0 | 0 |  |
| Thread | `metric-thread` | single choice | — | M3, M4, M5, M6, M8, M10, M12, M14, M16, M20, M24, M30 | no | 0 | 0 |  |
| Inside diameter | `inside-diameter` | number | mm | — | no | 0 | 0 |  |
| Force | `gas-spring-force` | single choice | — | 100 N, 150 N, 200 N, 300 N, 400 N, 500 N, 800 N | no | 0 | 0 |  |
| Shields & seals | `bearing-seal` | single choice | — | Open, ZZ (metal shields), 2RS (rubber seals) | no | 0 | 0 |  |
| Belt profile | `belt-profile` | single choice | — | Z (O), A, B, C, SPZ, SPA, SPB, PJ (poly-V), PK (poly-V) | no | 0 | 0 |  |
| Chain pitch | `chain-pitch` | single choice | — | 06B (9.525 mm), 08B (12.7 mm), 10B (15.875 mm), 12B (19.05 mm), 16B (25.4 mm) | no | 0 | 0 |  |
| Ratio | `gear-ratio` | single choice | — | 1:10, 1:20, 1:30, 1:40, 1:50, 1:60, 1:80, 1:100 | no | 0 | 0 |  |
| Mounting | `motor-mounting` | single choice | — | Foot (IM1081), Flange (IM3081), Foot and flange (IM2081) | no | 0 | 0 |  |
| Scale | `scale-range` | single choice | — | 0–1 bar, 0–4 bar, 0–6 bar, 0–10 bar, 0–16 bar, 0–25 bar | no | 0 | 0 |  |
| At rest | `valve-state` | single choice | — | Normally closed (NC), Normally open (NO) | no | 0 | 0 |  |
| Backup time | `backup-time` | number | h | — | no | 0 | 0 |  |
| Teeth per inch | `tooth-pitch` | single choice | — | 2/3 TPI, 3/4 TPI, 4/6 TPI, 5/8 TPI, 6/10 TPI, 8/12 TPI, 10/14 TPI | no | 0 | 0 |  |
| Measuring range | `precision-range` | number | mm | — | no | 0 | 0 |  |
| Readout | `readout` | single choice | — | Vernier, Dial, Digital | no | 0 | 0 |  |
| Square drive | `square-drive` | single choice | — | 1/4″, 3/8″, 1/2″, 3/4″, 1″ | no | 0 | 0 |  |
| Glove size | `glove-size` | single choice | — | 7 (S), 8 (M), 9 (L), 10 (XL), 11 (XXL) | no | 0 | 0 |  |
| Clothing size | `clothing-size` | single choice | — | 44–46 (S), 48–50 (M), 52–54 (L), 56–58 (XL), 60–62 (XXL) | no | 0 | 0 |  |
| Shoe size | `shoe-size` | single choice | — | 38, 39, 40, 41, 42, 43, 44, 45, 46, 47 | no | 0 | 0 |  |
| Lens | `lens-tint` | single choice | — | Clear, Tinted, Yellow, Mirrored | no | 0 | 0 |  |
| Filtration rating | `micron-rating` | single choice | — | 1 µm, 5 µm, 10 µm, 25 µm, 50 µm, 100 µm | no | 0 | 0 |  |
| Paper size | `paper-size` | single choice | — | A3, A4, A5 | no | 0 | 0 |  |
| Flush control | `flush-control` | single choice | — | Push button, Sensor | no | 0 | 0 |  |
| Shelves | `shelf-count` | single choice | — | 3 shelves, 4 shelves, 5 shelves, 6 shelves | no | 0 | 0 |  |
| Lifting height | `lift-height` | number | m | — | no | 0 | 0 |  |
| Works with | `works-with` | multiple choice | — | Yandex Alice, Google Home, Tuya / Smart Life, Apple Home | no | 0 | 0 |  |
| Load | `drum-load` | number | kg | — | no | 0 | 0 |  |
| Cooking zones | `burners` | single choice | — | 2 zones, 3 zones, 4 zones, 5 zones, 6 zones | no | 0 | 0 |  |
| Seats | `seats` | single choice | — | 1, 2, 3, 4, 6, 8 | no | 0 | 0 |  |
| Operation | `operation-type` | single choice | — | Chain, Cord, Spring (cordless), Motorised | no | 0 | 0 |  |
| Tree height | `tree-height` | number | m | — | no | 0 | 0 |  |
| Working width | `working-width` | number | mm | — | no | 0 | 0 |  |
| Engine | `engine-type` | single choice | — | Two-stroke, Four-stroke | no | 0 | 0 |  |
| Start | `starter-type` | single choice | — | Recoil (pull) start, Electric start | no | 0 | 0 |  |

## P6 Standards & certification

| Label | Key | Field type | Unit | Values | Suggestions | Subgroups | Filter in | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Standard | `standard` | multiple choice | — | GOST 31108 (common cements), GOST 10178 (Portland cement), EN 197-1 (cement), GOST 26633 (concrete), GOST 7473 (ready-mixed concrete), GOST 34028 (rebar), GOST 5781 (rebar), GOST 530 (ceramic bricks and blocks), GOST 379 (sand-lime bricks and blocks), GOST 31360 (autoclaved aerated concrete blocks), GOST 32614 (gypsum boards), GOST 9573 (mineral wool boards), GOST 15588 (polystyrene boards), GOST 965 (white Portland cement), GOST 22266 (sulfate-resisting cement), GOST 125 (gypsum binders), GOST 9179 (building lime), GOST 28013 (mortars), GOST 24211 (concrete admixtures), GOST 17608 (concrete paving slabs), GOST 6665 (kerb stones), GOST 13579 (foundation blocks), GOST 9561 (hollow-core floor slabs), GOST 8020 (concrete well rings), GOST 390 (fireclay refractories), GOST 6133 (concrete wall blocks), GOST 6428 (gypsum partition blocks), GOST 31938 (composite rebar), GOST 3282 (low-carbon steel wire), GOST 30136 (wire rod), GOST 23279 (welded reinforcing mesh), GOST 5336 (woven steel mesh), GOST 8509 (steel angles), GOST 8240 (steel channels), GOST 8239 (steel I-beams), GOST 30245 (steel hollow sections), GOST 19903 (hot-rolled steel sheet), GOST 31377 (gypsum plasters), GOST 31357 (cement-based dry mixes), GOST 31358 (floor dry mixes), EN 12004 (tile adhesives), EN 13888 (tile grouts), EN 13162 (mineral wool), EN 13163 (expanded polystyrene), EN 13164 (extruded polystyrene), GOST 24045 (profiled steel sheet), GOST 30340 (corrugated fibre-cement sheets), GOST 32806 (bitumen shingles), GOST 30547 (roll roofing and waterproofing), GOST 30693 (roofing and waterproofing mastics), GOST 8736 (building sand), GOST 8267 (crushed stone and gravel), GOST 23735 (sand and gravel mixes), GOST 32496 (porous aggregates), ISO 13006 (ceramic tiles), EN 14411 (ceramic tiles), EN 13329 (laminate flooring), GOST 28196 (water-dispersion paints), GOST 6465 (PF-115 enamels), GOST 8486 (softwood lumber), GOST 3916 (plywood), EN 300 (OSB), GOST 25129 (GF-021 primer), GOST 10632 (chipboard), GOST 32274 (MDF), GOST 4598 (hardboard), GOST 26816 (cement-bonded particle board), GOST 32415 (plastic pressure pipes), ISO 15874 (polypropylene hot and cold water pipes), GOST 18599 (polyethylene pressure pipes), GOST 3262 (steel water and gas pipes), GOST 31996 (power cables), IEC 60227 (PVC-insulated cables), IEC 60898-1 (circuit breakers), IEC 61008-1 (RCDs), IEC 61009-1 (RCBOs), IEC 61643-11 (surge protective devices), IEC 60884-1 (plugs and sockets), IEC 60669-1 (switches), IEC 62841 (power tool safety), DIN 933, DIN 934, DIN 125, DIN 975 | yes | 31 | 0 | The standards the maker states the product complies with. Not a certification. |
| Flammability group | `flammability` | single choice | — | Non-combustible (NG), G1 (low combustibility), G2 (moderately combustible), G3 (normally combustible), G4 (highly combustible) | no | 4 | 3 | Combustibility group as GOST 30244 names it. |
