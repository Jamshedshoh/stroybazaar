# Catalog change log

This log traces every name in the brief's source catalog (Part 1) to where it sits in this catalog, with the reason. It is written by hand, alongside the data files, and `pnpm catalog:docs` copies it into `docs/catalog/`.

Batch 1 is written and decided. Later batches are **planned**: the placement shown is the intent. It is settled, and this log updated, when that batch is written and the owner reviews it.

## How names were placed

- **One subgroup, one place.** A product sits in one subgroup only. The two source lists merge into one list of categories, with no departments: the five names both lists have (Hand Tools, Hardware, Heating & Cooling, Lighting, Plumbing & Janitorial) fold into one category each, the industrial part joining it as groups in a later batch. Where another category already owns a thing, a *shortcut* leads there instead of a second copy.
- **Kinds are fields, not levels.** Where a subgroup holds several kinds buyers choose between (cement: portland, white, sulfate-resisting), a choice field ("Kind of cement") covers them, and suppliers' searches find the subgroup by those kinds. The kinds were the product types of the five-level catalog, so their keys and names are the field's values.
- **A shortcut needs its target loaded.** A shortcut can only point at a batch that is approved at the same time. Shortcuts into batch 1 are added with the later batch that needs them.
- **Names are normalized, never dropped.** Store-section words ("Centre") are removed, and a name that misleads in Tajikistan is renamed. The source name stays in this log.
- **Old links keep working.** The 9 categories StroyBazaar sold before the catalog keep their ids as nodes of the new tree (see the last section).

## Batches

| Batch | Categories | Status |
|---|---|---|
| 1 | Building Materials, Floors & Area Rugs, Paint, Lumber & Composites, Plumbing, Electrical, Tools | Written; covers everything sold today |
| 2 | Bath, Kitchen, Doors & Windows, Hardware, Heating & Cooling, Lighting & Ceiling Fans; and the live categories' missing subcategories (see *Additions to the live categories*) | Additions written; the six categories planned |
| 3 | Industrial core: Fastening & Joining; Pipe, Tubing, Hose & Fittings; Electrical Power & Control; Flow & Level Control; Pressure & Temperature Control; Power Transmission; Raw Materials; Sealing; Lubricating; Abrading & Polishing; Sawing & Cutting; Measuring & Inspecting; Fabricating; and the industrial parts of Hand Tools, Hardware, Heating & Cooling and Lighting, as groups of Tools, Hardware, Heating & Cooling and Lighting & Ceiling Fans | Planned |
| 4 | Industrial supplies: Safety Supplies, Material Handling, Pulling & Lifting, Suspending, Filtering, Shipping, Office Supplies & Signs, Furniture & Storage, Facility & Grounds | Planned |
| 5 | Home and outdoor living: Appliances, Blinds & Window Coverings, Christmas, Cleaning (with the janitorial half of Plumbing & Janitorial), Décor & Furniture, Lawn & Garden Centre, Outdoor Living & Patio, Outdoor Power Equipment, Sheds & Outdoor Structures, Storage & Organization, Smart Home, Snow & Ice Removal | Planned |

## A. Industrial & MRO Supplies

The first source list. Its categories join the home list's in one list of categories; the five names both lists have fold into one category each.

| Source name | Becomes | Batch | Reason |
|---|---|---|---|
| Abrading & Polishing | Category. Abrasive belts, wheels, polishing compounds and industrial abrasives. Shortcut group to the cutting and grinding discs and sanding sheets in Tools. | planned, batch 3 | Discs and sheets for hand-held power tools are bought with the tools, so Tools owns them. |
| Electrical Power & Control | Category. Motor control (contactors, starters, drives), relays and timers, industrial power distribution, transformers. Shortcut groups to Wire & cable and Circuit protection in Electrical. | planned, batch 3 | Sits beside Electrical. Cable and breakers are the same products for homes and industry, so Electrical owns them. |
| Fabricating | Category. Welding machines, electrodes and wire, cutting torches, welding protection. | planned, batch 3 | Welding is its own trade. Tools gets a shortcut group to welding machines once batch 3 is approved. |
| Facility & Grounds | Category. Entrance matting, traffic and parking control, site maintenance. Shortcut groups to Lawn & Garden and Snow & Ice Removal. | planned, batch 4 | Keeps facility upkeep together; garden and snow products live in the home categories where most buyers look. |
| Fastening & Joining | Category. Bolts, screws, nuts, washers, anchors, nails, rivets, threaded rod. | planned, batch 3 | The single owner of fasteners. Home Hardware gets a shortcut group to it. |
| Filtering | Category. Air and HVAC filters, industrial liquid filters. Shortcut group to the household water filters in Plumbing. | planned, batch 4 | Household water filters are sold by plumbing suppliers, so Plumbing owns them. |
| Flow & Level Control | Category. Industrial valves, process pumps, level sensors and switches. Shortcut groups to the valves and water pumps in Plumbing. | planned, batch 3 | Household water valves and pumps belong to Plumbing; industrial process equipment stays here. |
| Furniture & Storage | Category. Shelving and racking, workbenches, tool and storage cabinets, lockers. | planned, batch 4 | Overlaps home Storage & Organization; heavy shelving lives here and home storage gets a shortcut. |
| Hand Tools | Merged into Tools (`tools`). General hand tools are its Hand tools group; the industrial-only ones (insulated, non-sparking, torque tools) join Tools as groups. | 1 (merge); planned, batch 3 (industrial groups) | Both lists have it, so it is one category. A hammer has one place, whichever list a buyer knows. |
| Hardware | Merged into Hardware: casters and wheels, latches, gas springs, magnets, machine handles and knobs join the home Hardware category as groups. | planned, batch 3 (industrial groups) | Both lists have it, so it is one category for door and cabinet hardware and industrial hardware alike. |
| Heating & Cooling | Merged into Heating & Cooling: unit heaters, industrial fans and blowers, HVAC parts and refrigerants join it as groups. | planned, batch 3 (industrial groups) | Both lists have it; air conditioners, boilers and radiators come with the category in batch 2. |
| Lighting | Merged into Lighting & Ceiling Fans: high-bay, flood, explosion-proof and emergency lighting join it as groups. | planned, batch 3 (industrial groups) | Both lists have it; lamps and indoor fixtures come with the category in batch 2. |
| Lubricating | Category. Oils, greases, lubrication equipment. | planned, batch 3 | No overlap. |
| Material Handling | Category. Hand trucks, carts, pallet trucks, containers and bins. Shortcut group to the wheelbarrows and concrete mixers in Tools. | planned, batch 4 | Wheelbarrows and mixers are bought for building sites with the tools, so Tools owns them. |
| Measuring & Inspecting | Category. Precision measuring (calipers, micrometers, gauges) and test instruments (multimeters, thermometers, moisture meters). Shortcut group to the measuring and layout tools in Tools. | planned, batch 3 | Tape measures, levels and laser levels are site tools and live in Tools. |
| Office Supplies & Signs | Category. Office supplies, safety and information signs, labels. | planned, batch 4 | No overlap. |
| Pipe, Tubing, Hose & Fittings | Category. Rubber, hydraulic and pneumatic hose, tubing, industrial fittings and couplings. Shortcut groups to the pipes and fittings in Plumbing. | planned, batch 3 | Water, heating and gas pipes (PP-R, PE, metal-plastic, steel water-gas) are bought by plumbers, so Plumbing owns them. |
| Plumbing & Janitorial | Split. The plumbing half merges into Plumbing (`plumbing`); the janitorial half (commercial cleaning, restroom and waste supplies) merges into Cleaning. | 1 (plumbing); planned, batch 5 (janitorial, with Cleaning) | The two halves are different trades. Cleaning comes in batch 5, so the janitorial groups join it then. |
| Power Transmission | Category. Bearings, belts, chains and sprockets, couplings, motors and gearboxes. | planned, batch 3 | No overlap. |
| Pressure & Temperature Control | Category. Pressure and temperature gauges, regulators, switches and sensors. | planned, batch 3 | No overlap; heating-system gauges get a shortcut from Plumbing. |
| Pulling & Lifting | Category. Hoists, winches, jacks, lifting clamps. | planned, batch 4 | No overlap. |
| Raw Materials | Category. Non-ferrous metal stock, plastic and rubber stock. Shortcut group to the steel used in building in Building Materials. | planned, batch 3 | Rebar, mesh and the steel sections builders buy (angles, channels, beams, profile tubes, sheet) live in Building Materials. |
| Safety Supplies | Category. Personal protective equipment, workwear, fall protection, fire safety, first aid. | planned, batch 4 | No overlap. |
| Sawing & Cutting | Category. Band saw blades, industrial saws, knives and cutting tools. Shortcut group to the saw blades and drill bits in Tools. | planned, batch 3 | Accessories for hand-held power tools are bought with the tools, so Tools owns them. |
| Sealing | Category. Gaskets, O-rings, oil seals, packing. Shortcut groups to the construction sealants in Building Materials and the thread sealing in Plumbing. | planned, batch 3 | Silicone and foam sealants are building products; thread tape and paste are plumbing products. |
| Shipping | Renamed **Shipping & Packaging**. Category: film, tape, boxes, strapping, packaging equipment. | planned, batch 4 | What is sold is packaging, not shipping. |
| Suspending | Category. Chain, wire rope and rope, slings, rigging hardware. | planned, batch 4 | Kept apart from Pulling & Lifting, which holds the lifting machines. The owner confirms the split when batch 4 is reviewed. |

## B. Home Improvement & Building Supplies

The second source list. Its building-trade categories come first in the navigation (`order.yaml`); every category sold today is here.

| Source name | Becomes | Batch | Reason |
|---|---|---|---|
| Appliances | Category. Large and small household appliances. Shortcut group to the water heaters in Plumbing. | planned, batch 5 | Water heaters are installed by plumbers, so Plumbing owns them. |
| Bath | Category. Bathroom furniture, mirrors and accessories. Shortcut groups to the toilets, sinks, bathtubs, showers and faucets in Plumbing. | planned, batch 2 | In Tajikistan "сантехника" covers fixtures and pipes alike and the same suppliers sell both, so Plumbing owns the fixtures. |
| Blinds & Window Coverings | Category. Blinds, curtains and rails, shutters. | planned, batch 5 | No overlap. |
| Building Materials | Category `building-materials`: cement and concrete, masonry, rebar and steel, drywall and plaster, insulation, roofing, siding and facades, waterproofing, adhesives, sealants and dry mixes, aggregates. | 1 | Holds the old Cement, Rebar and Bricks & blocks categories. Roofing (a brief Part 6 domain, not a source name) is a group here. |
| Christmas | Renamed **New Year & Holidays**. Category: decorations, trees, lights, gifts. | planned, batch 5 | The winter holiday in Tajikistan is New Year; the products are the same. |
| Cleaning | Category. Household and commercial cleaning products and tools, restroom and waste supplies (the janitorial half of Plumbing & Janitorial). | planned, batch 5 | One category for cleaning, whoever buys it. |
| Décor & Furniture | Category. Home furniture, décor, mirrors, rugs other than floor coverings. | planned, batch 5 | Floor rugs live in Floors & Area Rugs. |
| Doors & Windows | Category. Interior and entry doors, windows, frames, sills, garage doors. | planned, batch 2 | Door locks and handles live in home Hardware, with a shortcut. |
| Electrical | Category `electrical`: wire and cable, wiring devices (sockets, switches), circuit protection and distribution boards, cable management, extension leads, electrical installation supplies. | 1 | The old Electrical category. Lamps and fixtures go to Lighting & Ceiling Fans (batch 2); industrial controls go to Electrical Power & Control (batch 3). |
| Floors & Area Rugs | Category `floors`: tile (group `tiles`), laminate, vinyl and linoleum, wood flooring, carpet and rugs, underlay, flooring accessories. | 1 | The old Tiles category becomes the Tile group. |
| Hardware | Category. Door, cabinet and furniture hardware, locks, hooks and hangers, shelf brackets, house numbers; the industrial hardware joins it in batch 3, with a shortcut group to Fastening & Joining. | planned, batch 2 | Same name in both lists, so one category. |
| Heating & Cooling | Category. Air conditioners, heaters, boilers, radiators, underfloor heating, ventilation; the industrial heating and cooling joins it in batch 3. | planned, batch 2 | Same name in both lists, so one category. |
| Kitchen | Category. Kitchen cabinets, countertops, kitchen storage. Shortcut group to the kitchen sinks and faucets in Plumbing. | planned, batch 2 | Same reason as Bath. |
| Lawn & Garden Centre | Renamed **Lawn & Garden**. Category: garden tools, watering and irrigation, plants and seeds, fertilizers, fencing for gardens. | planned, batch 5 | "Centre" is a store-section word. |
| Lighting & Ceiling Fans | Category. Lamps and bulbs, indoor fixtures, outdoor lights, ceiling fans; the industrial Lighting joins it in batch 3. | planned, batch 2 | Lighting is in both lists, so one category. |
| Lumber & Composites | Category `timber`: lumber and boards, beams, sheet goods (plywood, OSB, MDF, chipboard), mouldings, composite decking. | 1 | The old Timber category; its id is kept so old links work. |
| Outdoor Living & Patio | Category. Patio furniture, grills, shade, outdoor heating. | planned, batch 5 | No overlap. |
| Outdoor Power Equipment | Category. Generators, lawn mowers, trimmers, chainsaws, pressure washers. | planned, batch 5 | Tools gets a shortcut group to generators once batch 5 is approved. |
| Paint | Category `paint`: interior and exterior paint, primers, enamels, varnishes and stains, spray paint, painting tools and supplies. | 1 | The old Paint category. |
| Plumbing | Category `plumbing`: pipes and fittings, valves, plumbing fixtures (toilets, sinks, bathtubs, showers, faucets), water heaters, pumps, water treatment, drainage and sewerage. | 1 | The old Plumbing category, plus the plumbing half of Plumbing & Janitorial. Fixtures are here for the reason given under Bath. |
| Sheds & Outdoor Structures | Category. Sheds, gazebos, greenhouses, carports. | planned, batch 5 | No overlap. |
| Storage & Organization | Category. Household and garage storage, closet systems. Shortcut group to the shelving in Furniture & Storage. | planned, batch 5 | Heavy shelving lives in the industrial category. |
| Smart Home | Category. Smart devices, security cameras, video doorbells, smart switches. | planned, batch 5 | Ordinary switches and sockets live in Electrical. |
| Tools | Category `tools`: power tools, hand tools, measuring and layout tools, power-tool accessories (blades, discs, bits), building-site equipment (concrete mixers, plate compactors, air compressors, wheelbarrows, ladders), tool storage. | 1 | The old Tools category, plus the general hand tools of Hand Tools. |
| Snow & Ice Removal | Category. Snow shovels and pushers, snow blowers, de-icers. | planned, batch 5 | Winters in the mountain regions make it a real need; kept as its own category. |

## Additions to the live categories

The owner's store list (2026-12-25) names subcategories the batch 1 files did not have. They join their category in batch 2 (`batch: 2` on the entry), so the approved batch 1 does not change.

| Source name | Becomes | Batch | Reason |
|---|---|---|---|
| Building Materials › Ladders & Scaffolding | Group Scaffolding & formwork (scaffolding, formwork), with a shortcut to the ladders in Tools. | 2 | Tools owns ladders. |
| Building Materials › Moulding & Millwork | Group Mouldings & millwork (ceiling coving, mouldings, door casings, columns, ceiling roses). | 2 | Planed wooden mouldings stay in Lumber & Composites › Planed timber. |
| Building Materials › Wall Panelling | Group Wall panels (PVC, MDF, 3D gypsum, slatted WPC). | 2 | Lumber & Composites gets a shortcut to it. |
| Building Materials › Ceiling Tiles & Accessories | Group Ceilings (suspended ceilings, stretch ceilings). | 2 | Stretch ceilings are a common finish here. |
| Building Materials › Fencing & Gates | Group Fencing & gates (fencing, gates), with a shortcut to chain-link and wire mesh. | 2 | Lumber & Composites gets a shortcut to it. |
| Building Materials › Plexiglass & Acrylic Sheets | Group Acrylic & plastic sheets. | 2 | Polycarbonate stays with the roofing sheets. |
| Building Materials › Decking | Shortcut group to Lumber & Composites › Decking & composites. | 2 | Lumber & Composites owns decking. |
| Building Materials › Ventilation & Ductwork | Shortcut group to the ventilation in Heating & Cooling. | planned, batch 2 | Added with Heating & Cooling, which owns it. |
| Building Materials › Concrete, Cement & Masonry, Drywall, Insulation, Siding, Roofing & Gutters | Groups of Building Materials. | 1 | — |
| Lumber & Composites › Engineered Wood Products | Group Engineered timber (glulam, LVL, I-joists). | 2 | — |
| Lumber & Composites › Shims | Group Shims & wedges. | 2 | — |
| Lumber & Composites › Pressure Treated Lumber | A value of Treatment ("Pressure-treated") on sawn timber. | 2 | A treatment, not another product. |
| Lumber & Composites › Fencing & Gates, Wall Panelling | Shortcut groups to Fencing & gates and Wall panels in Building Materials. | 2 | Building Materials owns them. |
| Lumber & Composites › Boards Planks & Panels, Dimensional Lumber & Studs, Plywood, Decking | Groups of Lumber & Composites. | 1 | — |
| Floors & Area Rugs › Stair Parts | Group Stair parts (treads, risers, balusters, handrails, newel posts). | 2 | — |
| Floors & Area Rugs › Garage Flooring, Exercise & Gym Flooring | Group Rubber & garage flooring. | 2 | The same rubber and PVC tiles serve both. |
| Floors & Area Rugs › Hybrid Resilient Flooring | Subgroup Hybrid & SPC flooring under Laminate & wood flooring. | 2 | Sold and laid like laminate (click-lock). |
| Floors & Area Rugs › Underfloor Heating | Shortcut group to the underfloor heating in Heating & Cooling. | planned, batch 2 | Added with Heating & Cooling, which owns it. |
| Floors & Area Rugs › Area Rugs & Mats, Carpet & Carpet Tile, Flooring Tools & Accessories, Laminate Flooring, Tile, Vinyl Flooring, Wood Flooring | Groups of Floors & Area Rugs. | 1 | — |
| Electrical › Solar Power | Group Solar power (panels; inverters and charge controllers), with a shortcut to storage batteries. | 2 | — |
| Electrical › Fire Safety | Group Fire safety (smoke and gas detectors; extinguishers and fire blankets). | 2 | — |
| Electrical › Home Security Systems | Group Security systems (video surveillance; alarms, intercoms and doorbells). | 2 | Smart Home (batch 5) gets a shortcut to it; smart Wi-Fi devices live there. |
| Electrical › Batteries & Chargers | Group Batteries & chargers (household and storage batteries, chargers, power banks). | 2 | Power-tool batteries stay in Tools. |
| Electrical › Home Electronics | Group Home electronics (TV mounts and antennas; HDMI, USB and audio cables). | 2 | — |
| Electrical › Electrical Tools & Accessories | Group Electrical tools & testers (testers and multimeters; strippers and crimpers). | 2 | — |
| Electrical › Light Bulbs | Lighting & Ceiling Fans. | planned, batch 2 | Lighting owns lamps; Electrical gets a shortcut group when Lighting is written. |
| Electrical › Generators | Outdoor Power Equipment. | planned, batch 5 | A shortcut from Electrical comes with batch 5. |
| Electrical › Holiday Power Essentials | Extension leads & adapters. | 1 | A store promotion, not a section. |
| Electrical › Dimmers, Switches & Outlets, Wall Plates, Electrical Boxes, Conduit & Fittings, Extension Cords & Surge Protectors, Power Distribution, Wire | Groups of Electrical. | 1 | — |
| Plumbing › Watering & Irrigation | Group Watering & irrigation (garden hoses; drip irrigation; sprinklers and timers). | 2 | Lawn & Garden (batch 5) gets a shortcut to it. |
| Plumbing › Plumbing Repair Parts | Subgroup Plumbing repair parts under Fixtures (cartridges, fill valves, flush mechanisms, gaskets, shower hoses). | 2 | — |
| Plumbing › Plumbing Tools, Drain Openers, Augers & Plungers | Group Plumbing tools (pipe welders; drain augers and plungers), with a shortcut to the pipe wrenches in Tools. | 2 | Tools owns wrenches. |
| Bath › Toilets, Toilet Seats & Bidets | Bidets: subgroup Bidets under Plumbing › Fixtures; toilets and seats were already there. | 2 | Plumbing owns the fixtures (see Bath). |
| Plumbing › Water Heaters, Pipe & Fittings, Plumbing Valves, Pumps, Plumbing Accessories, Pipe Insulation & Fittings, Water Dispensers & Filtration Systems, Bathroom Faucets & Shower Heads, Stops, Drains & Drain Plugs | Groups of Plumbing. | 1 | — |
| Paint › Decorative & Craft Paint | Group Decorative finishes (decorative plasters; effect and craft paints). | 2 | — |
| Paint › Adhesives & Sealants, Waterproofing & Sealers | Building Materials (Adhesives, sealants & dry mixes; Waterproofing). | 1 | Builders buy them with building materials. |
| Paint › Concrete & Garage Floor Finishes | Floor paint, a kind of enamel in Paint › Enamels & metal paints. | 1 | — |
| Paint › Exterior Paints & Coatings, Exterior Wood Stains and Finishes, Interior Paints, Interior Stains & Finishes, Paint Supplies, Tools & Applicators, Primers, Spray Paint | Groups of Paint. | 1 | — |
| Tools › Woodworking Tools | Group Woodworking tools (machines; clamps and vises; chisels and planes). | 2 | — |
| Tools › Wet/Dry Vacuums & Accessories | Subgroup Wet/dry vacuums under Power tools. | 2 | — |
| Tools › Automotive | Group Automotive tools (jacks and axle stands; jump starters and chargers). | 2 | — |
| Tools › Air Tools & Compressors | Building-site equipment (air compressors). | 1 | — |
| Tools › Apparel & Safety Gear | Safety Supplies. | planned, batch 4 | — |
| Tools › Welding & Soldering | Fabricating. | planned, batch 3 | — |
| Tools › Generators | Outdoor Power Equipment. | planned, batch 5 | — |
| Tools › Power Tools, Power Tool Accessories, Hand Tools, Tool Storage | Groups of Tools. | 1 | — |
| Shop All, Gift Cards, Holiday Tool Deals, Tools Savings, Paint Selector, Need Help building your Deck & Fence? | Not catalog sections. | — | Store links, not products. |

## The categories sold before the catalog

Their ids stay node ids, so old links, products and RFQs keep working (Task 18 moves the products in).

| Old category | Old id | New node |
|---|---|---|
| Cement | `cement` | Building Materials › Cement and concrete |
| Rebar | `rebar` | Building Materials › Rebar and steel › Rebar |
| Bricks & blocks | `bricks` | Building Materials › Masonry |
| Tiles | `tiles` | Floors & Area Rugs › Tile |
| Paint | `paint` | Paint |
| Plumbing | `plumbing` | Plumbing |
| Electrical | `electrical` | Electrical |
| Timber | `timber` | Lumber & Composites |
| Tools | `tools` | Tools |
