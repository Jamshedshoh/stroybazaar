# Catalog change log

This log traces every name in the brief's source catalog (Part 1) to where it sits in this catalog, with the reason. It is written by hand, alongside the data files, and `pnpm catalog:docs` copies it into `docs/catalog/`.

Batch 1 is written and decided. Later batches are **planned**: the placement shown is the intent. It is settled, and this log updated, when that batch is written and the owner reviews it.

## How names were placed

- **One subgroup, one place.** A product sits in one subgroup only. The two source lists merge into one list of categories, with no departments: the five names both lists have (Hand Tools, Hardware, Heating & Cooling, Lighting, Plumbing & Janitorial) fold into one category each, the industrial part joining it as groups in a later batch. Where another category already owns a thing, a *shortcut* leads there instead of a second copy.
- **Kinds are fields, not levels.** Where a subgroup holds several kinds buyers choose between (cement: portland, white, sulfate-resisting), a choice field ("Kind of cement") covers them, and suppliers' searches find the subgroup by those kinds. The kinds were the product types of the five-level catalog, so their keys and names are the field's values.
- **Ways in kept.** The five-level batch 1 reached tile adhesive and grout from Floors › Tile, and bitumen rolls from Roofing, by shortcuts to product types. With no types, those shortcuts lead to the subgroups that hold them: Dry mixes and Waterproofing, where the kind filter narrows the list.
- **One name, one kind.** A kind of product has one kind field. Where an industrial or seasonal list repeats a home one, its name says how it differs (Flanged ball valve, Smart motion sensor, Outdoor festoon lights), and the voltage monitoring relay lives only in Electrical's protective devices, which Electrical Power & Control reaches by a shortcut.
- **A shortcut needs its target loaded.** A shortcut can only point at a batch that is approved at the same time. Shortcuts into batch 1 are added with the later batch that needs them.
- **Names are normalized, never dropped.** Store-section words ("Centre") are removed, and a name that misleads in Tajikistan is renamed. The source name stays in this log.
- **Old links keep working.** The 9 categories StroyBazaar sold before the catalog keep their ids as nodes of the new tree (see the last section).

## Batches

| Batch | Categories | Status |
|---|---|---|
| 1 | Building Materials, Floors & Area Rugs, Paint, Lumber & Composites, Plumbing, Electrical, Tools | Written; covers everything sold today |
| 2 | Bath, Kitchen, Doors & Windows, Hardware, Heating & Cooling, Lighting & Ceiling Fans; and the live categories' missing subcategories (see *Additions to the live categories*) | Written; awaiting the owner's review (`pnpm catalog:docs --batches 1,2`) |
| 3 | Industrial core: Fastening & Joining; Pipe, Tubing, Hose & Fittings; Electrical Power & Control; Flow & Level Control; Pressure & Temperature Control; Power Transmission; Raw Materials; Sealing; Lubricating; Abrading & Polishing; Sawing & Cutting; Measuring & Inspecting; Fabricating; and the industrial parts of Hand Tools, Hardware, Heating & Cooling and Lighting, as groups of Tools, Hardware, Heating & Cooling and Lighting & Ceiling Fans | Written; awaiting the owner's review (`pnpm catalog:docs --batches 1,2,3`) |
| 4 | Industrial supplies: Safety Supplies, Material Handling, Pulling & Lifting, Suspending, Filtering, Shipping, Office Supplies & Signs, Furniture & Storage, Facility & Grounds | Written; awaiting the owner's review (`pnpm catalog:docs --batches 1,2,3,4`) |
| 5 | Home and outdoor living: Appliances, Blinds & Window Coverings, Christmas, Cleaning (with the janitorial half of Plumbing & Janitorial), Décor & Furniture, Lawn & Garden Centre, Outdoor Living & Patio, Outdoor Power Equipment, Sheds & Outdoor Structures, Storage & Organization, Smart Home, Snow & Ice Removal | Written; awaiting the owner's review (`pnpm catalog:docs --batches 1,2,3,4,5`) |

## A. Industrial & MRO Supplies

The first source list. Its categories join the home list's in one list of categories; the five names both lists have fold into one category each.

| Source name | Becomes | Batch | Reason |
|---|---|---|---|
| Abrading & Polishing | Category `abrading-polishing`: sanding belts and rolls, grinding wheels and points, polishing. Shortcut group to the cutting and grinding discs and sanding sheets in Tools. | 3 | Discs and sheets for hand-held power tools are bought with the tools, so Tools owns them. |
| Electrical Power & Control | Category `electrical-power-control`: contactors and starters, drives, relays and timers, control devices, sensors, transformers, industrial plugs and sockets. Shortcut groups to the power cable, circuit protection and distribution boards in Electrical. | 3 | Sits beside Electrical. Cable and breakers are the same products for homes and industry, so Electrical owns them. |
| Fabricating | Category `fabricating`: welding machines, electrodes and wire, gas welding and cutting, soldering, welding protection and accessories. | 3 | Welding is its own trade. Tools gets a shortcut group to it. |
| Facility & Grounds | Category `facility-grounds`: entrance matting, traffic and parking control, spill control and floor marking; a shortcut group to Lawn & Garden and Snow & Ice Removal joins it in batch 5. | 4 | Keeps facility upkeep together; garden and snow products live in the home categories where most buyers look. |
| Fastening & Joining | Category `fastening-joining`: screws, bolts, nuts and washers, threaded rod, anchors and wall plugs, nails, rivets and staples. | 3 | The single owner of fasteners. Home Hardware gets a shortcut group to it. |
| Filtering | Category `filtering`: HVAC filters, compressed-air filters, industrial liquid filters. Shortcut to the household water filters in Plumbing. | 4 | Household water filters are sold by plumbing suppliers, so Plumbing owns them; Heating & Cooling leads here for HVAC filters. |
| Flow & Level Control | Category `flow-level-control`: industrial valves, solenoid and actuated valves, process pumps, water and flow meters, level switches. Shortcut groups to the valves and water pumps in Plumbing. | 3 | Household water valves and pumps belong to Plumbing; industrial process equipment stays here. |
| Furniture & Storage | Category `furniture-storage`: shelving and racking, workbenches, tool and storage cabinets, lockers. | 4 | Overlaps home Storage & Organization; heavy shelving lives here and home storage gets a shortcut in batch 5. |
| Hand Tools | Merged into Tools (`tools`). General hand tools are its Hand tools group; the industrial-only ones (torque, non-sparking tools, pullers) join Tools as its Industrial hand tools group (`batch: 3`), with a shortcut to the insulated tools in Electrical. | 1 (merge); 3 (industrial groups) | Both lists have it, so it is one category. A hammer has one place, whichever list a buyer knows. |
| Hardware | Merged into Hardware (`hardware`): casters and wheels, latches, gas springs, magnets, machine handles and knobs join the home Hardware category as its Industrial hardware group (`batch: 3`). | 3 (industrial groups) | Both lists have it, so it is one category for door and cabinet hardware and industrial hardware alike. |
| Heating & Cooling | Merged into Heating & Cooling (`heating-cooling`): unit heaters and air curtains, industrial fans and blowers, refrigerants and HVAC parts join it as its Industrial group (`batch: 3`). | 3 (industrial groups) | Both lists have it; air conditioners, boilers and radiators come with the category in batch 2. |
| Lighting | Merged into Lighting & Ceiling Fans (`lighting`): high-bay, explosion-proof and emergency lighting join it as its Industrial lighting group (`batch: 3`); floodlights are already its Outdoor lighting. | 3 (industrial groups) | Both lists have it; lamps and indoor fixtures come with the category in batch 2. |
| Lubricating | Category `lubricating`: oils, greases and pastes, lubricant sprays, lubrication equipment. | 3 | No overlap. |
| Material Handling | Category `material-handling`: hand trucks and trolleys, pallet trucks and stackers, containers, crates and pallets. Shortcut group to the wheelbarrows and concrete mixers in Tools. | 4 | Wheelbarrows and mixers are bought for building sites with the tools, so Tools owns them. |
| Measuring & Inspecting | Category `measuring-inspecting`: precision measuring (calipers, micrometers, gauges), test instruments (thermometers, moisture meters, thermal cameras), inspection tools. Shortcut groups to the measuring and layout tools in Tools and the multimeters and testers in Electrical. | 3 | Tape measures, levels and laser levels are site tools and live in Tools; multimeters are Electrical's tools and testers (batch 2). |
| Office Supplies & Signs | Category `office-supplies-signs`: safety signs, information signs, labels and tags, paper, pens and markers, office accessories. | 4 | No overlap. |
| Pipe, Tubing, Hose & Fittings | Category `pipe-tubing-hose`: industrial hose, hose couplings and clamps, tubing, steel pipe fittings and flanges. Shortcuts to the pipes and fittings in Plumbing. | 3 | Water, heating and gas pipes (PP-R, PE, metal-plastic, steel water-gas) are bought by plumbers, so Plumbing owns them. |
| Plumbing & Janitorial | Split. The plumbing half merges into Plumbing (`plumbing`), and its commercial restroom fixtures (urinals, flush valves) join Plumbing's fixtures (`batch: 4`); the janitorial half (commercial cleaning, restroom and waste supplies) merges into Cleaning (`cleaning`). | 1 (plumbing); 4 (restroom fixtures); 5 (janitorial, with Cleaning) | The two halves are different trades. Cleaning comes in batch 5, so the janitorial groups join it then. |
| Power Transmission | Category `power-transmission`: bearings, belts and pulleys, chains and sprockets, electric motors, gearboxes, shaft couplings. | 3 | No overlap. |
| Pressure & Temperature Control | Category `pressure-temperature-control`: pressure gauges and thermometers, regulators, pressure switches, temperature sensors and controllers. Shortcut to the room thermostats in Heating & Cooling. | 3 | No overlap; Plumbing gets a shortcut to the gauges, which heating systems use. |
| Pulling & Lifting | Category `pulling-lifting`: hoists, winches, lifting clamps and beam trolleys. Shortcut to the jacks in Tools. | 4 | Car and bottle jacks are sold with the tools (Tools' automotive, batch 2); chain, rope and slings are Suspending's. |
| Raw Materials | Category `raw-materials`: non-ferrous and stainless metal stock (sheet, bar, tube, wire), engineering plastics, rubber stock. Shortcut to the steel sections in Building Materials. | 3 | Rebar, mesh and the steel sections builders buy (angles, channels, beams, profile tubes, sheet) live in Building Materials. |
| Safety Supplies | Category `safety-supplies`: head, eye and face protection, hearing and respiratory protection, work gloves, workwear and safety footwear, fall protection, first aid. Shortcut to the fire safety in Electrical. | 4 | Smoke detectors and extinguishers are sold by electrical suppliers (Electrical's fire safety, batch 2). |
| Sawing & Cutting | Category `sawing-cutting`: band saw blades, hole saws, taps and dies, machining cutters, knives and blades. Shortcut group to the saw blades and drill bits in Tools. | 3 | Accessories for hand-held power tools are bought with the tools, so Tools owns them. |
| Sealing | Category `sealing`: O-rings, gaskets, oil seals, gland packing. Shortcuts to the construction sealants in Building Materials and the thread sealing in Plumbing. | 3 | Silicone and foam sealants are building products; thread tape and paste are plumbing products. |
| Shipping | Renamed **Shipping & Packaging**. Category `packaging`: stretch film and bubble wrap, packing and duct tape, boxes and sacks, strapping and tools. | 4 | What is sold is packaging, not shipping. Masking tape stays Paint's. |
| Suspending | Category `suspending`: chain, wire rope, rope and cord, lifting slings, shackles, hooks and clips. | 4 | Kept apart from Pulling & Lifting, which holds the lifting machines. The owner confirms the split when batch 4 is reviewed. |

## B. Home Improvement & Building Supplies

The second source list. Its building-trade categories come first in the navigation (`order.yaml`); every category sold today is here.

| Source name | Becomes | Batch | Reason |
|---|---|---|---|
| Appliances | Category `appliances`: cookers, hobs and ovens, hoods, microwaves, fridges and freezers, dishwashers, washing machines and dryers, small kitchen appliances, vacuum cleaners and irons. Shortcut group to the water heaters in Plumbing and the air conditioners in Heating & Cooling. | 5 | Water heaters are installed by plumbers and air conditioners by HVAC fitters, so those categories own them. Kitchen gets a shortcut to cooking appliances. |
| Bath | Category `bath`: bathroom furniture, mirrors, accessories and heated towel rails. Shortcuts to the toilets, bidets, basins, baths, showers, taps and drains in Plumbing, and to the exhaust fans in Heating & Cooling. | 2 | In Tajikistan "сантехника" covers fixtures and pipes alike and the same suppliers sell both, so Plumbing owns the fixtures. |
| Blinds & Window Coverings | Category `blinds-window-coverings`: blinds, curtains and net curtains, curtain rails and rods. Shortcut to the roller shutters and insect screens in Doors & Windows. | 5 | Shutters are fitted with the windows, so Doors & Windows owns them; Doors & Windows and Hardware lead here. |
| Building Materials | Category `building-materials`: cement and concrete, masonry, rebar and steel, drywall and plaster, insulation, roofing, siding and facades, waterproofing, adhesives, sealants and dry mixes, aggregates. | 1 | Holds the old Cement, Rebar and Bricks & blocks categories. Roofing (a brief Part 6 domain, not a source name) is a group here. |
| Christmas | Renamed **New Year & Holidays**. Category `new-year-holidays`: artificial trees and tree decorations, festive lights, party, gift and seasonal décor. | 5 | The winter holiday in Tajikistan is New Year; the products are the same. |
| Cleaning | Category `cleaning`: household and after-build cleaners, cleaning tools, paper, soap and dispensers, bins and bin bags (the janitorial half of Plumbing & Janitorial). Shortcut group to the vacuum cleaners in Appliances and the wet & dry vacuums in Tools. | 5 | One category for cleaning, whoever buys it. |
| Décor & Furniture | Category `decor-furniture`: living room, bedroom and dining furniture, mirrors and wall décor, home textiles, vases, candles and ornaments. Shortcut group to the rugs in Floors & Area Rugs and the bathroom furniture in Bath. | 5 | Floor rugs live in Floors & Area Rugs, bathroom furniture in Bath. |
| Doors & Windows | Category `doors-windows`: interior and entrance doors, frames and casings, windows and sills, roof windows, garage doors, insect screens and roller shutters, seals and thresholds. | 2 | Door and window handles, locks and hinges live in Hardware, with shortcuts. |
| Electrical | Category `electrical`: wire and cable, wiring devices (sockets, switches), circuit protection and distribution boards, cable management, extension leads, electrical installation supplies. | 1 | The old Electrical category. Lamps and fixtures go to Lighting & Ceiling Fans (batch 2); industrial controls go to Electrical Power & Control (batch 3). |
| Floors & Area Rugs | Category `floors`: tile (group `tiles`), laminate, vinyl and linoleum, wood flooring, carpet and rugs, underlay, flooring accessories. | 1 | The old Tiles category becomes the Tile group. |
| Hardware | Category `hardware`: door, window, cabinet and gate hardware, brackets and timber connectors, hooks, padlocks and safes, mailboxes; a shortcut group to Fastening & Joining and the industrial hardware join it in batch 3. | 2 | Same name in both lists, so one category. |
| Heating & Cooling | Category `heating-cooling`: air conditioning, heating systems (boilers, radiators, underfloor heating, thermostats), heaters and fireplaces, ventilation, air quality, fans; the industrial heating and cooling joins it in batch 3. | 2 | Same name in both lists, so one category. |
| Kitchen | Category `kitchen`: kitchen furniture, countertops and splashbacks, kitchen storage, sink accessories. Shortcuts to the sinks, taps and water filters in Plumbing and the cabinet hardware in Hardware. | 2 | Same reason as Bath. Cooking appliances come with Appliances (batch 5). |
| Lawn & Garden Centre | Renamed **Lawn & Garden**. Category `lawn-garden`: garden tools, seeds, bulbs and plants, soil, fertilisers and pest control, pots, planters and greenhouse supplies. Shortcut group to the watering and irrigation in Plumbing, the fencing in Building Materials and the wheelbarrows in Tools. | 5 | "Centre" is a store-section word. Watering is sold by plumbing suppliers, so Plumbing owns it (batch 2). |
| Lighting & Ceiling Fans | Category `lighting`: light bulbs and smart lighting, indoor lights, LED strips, outdoor lights, ceiling fans, lighting parts; the industrial Lighting joins it in batch 3. | 2 | Lighting is in both lists, so one category. |
| Lumber & Composites | Category `timber`: lumber and boards, beams, sheet goods (plywood, OSB, MDF, chipboard), mouldings, composite decking. | 1 | The old Timber category; its id is kept so old links work. |
| Outdoor Living & Patio | Category `outdoor-living`: garden furniture, grills, mangals and accessories, umbrellas and shade, hammocks, swings and pools, camping. Shortcut group to the outdoor heaters in Heating & Cooling and the outdoor lighting in Lighting & Ceiling Fans. | 5 | No overlap. |
| Outdoor Power Equipment | Category `outdoor-power-equipment`: generators, lawn mowers, trimmers and brush cutters, chainsaws, cultivators and walk-behind tractors, pressure washers and blowers. Shortcut to the snow blowers in Snow & Ice Removal. | 5 | Electrical gets a shortcut to generators and Tools a shortcut group to the category. |
| Paint | Category `paint`: interior and exterior paint, primers, enamels, varnishes and stains, spray paint, painting tools and supplies. | 1 | The old Paint category. |
| Plumbing | Category `plumbing`: pipes and fittings, valves, plumbing fixtures (toilets, sinks, bathtubs, showers, faucets), water heaters, pumps, water treatment, drainage and sewerage. | 1 | The old Plumbing category, plus the plumbing half of Plumbing & Janitorial. Fixtures are here for the reason given under Bath. |
| Sheds & Outdoor Structures | Category `sheds-outdoor-structures`: sheds and garden buildings, gazebos and pergolas, greenhouses, carports and awnings. | 5 | No overlap. Doors & Windows leads here for awnings. |
| Storage & Organization | Category `storage-organization`: boxes and baskets, closet and wardrobe systems, garage and wall storage, laundry and drying. Shortcut group to the shelving in Furniture & Storage and the kitchen storage in Kitchen. | 5 | Heavy shelving lives in the industrial category. |
| Smart Home | Category `smart-home`: smart switches, plugs and curtain motors, hubs and smart speakers, smart sensors. Shortcut group to the security systems in Electrical, the smart lighting in Lighting & Ceiling Fans, the locks in Hardware and the thermostats in Heating & Cooling. | 5 | Ordinary switches and sockets, cameras and alarms are Electrical's; smart bulbs are Lighting's; a smart lock is a lock and a Wi-Fi thermostat a thermostat. |
| Tools | Category `tools`: power tools, hand tools, measuring and layout tools, power-tool accessories (blades, discs, bits), building-site equipment (concrete mixers, plate compactors, air compressors, wheelbarrows, ladders), tool storage. | 1 | The old Tools category, plus the general hand tools of Hand Tools. |
| Snow & Ice Removal | Category `snow-ice-removal`: snow shovels and ice tools, snow blowers, de-icers and grit. | 5 | Winters in the mountain regions make it a real need; kept as its own category. |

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
| Building Materials › Ventilation & Ductwork | Shortcut group to the ventilation in Heating & Cooling. | 2 | Heating & Cooling owns it. |
| Building Materials › Concrete, Cement & Masonry, Drywall, Insulation, Siding, Roofing & Gutters | Groups of Building Materials. | 1 | — |
| Lumber & Composites › Engineered Wood Products | Group Engineered timber (glulam, LVL, I-joists). | 2 | — |
| Lumber & Composites › Shims | Group Shims & wedges. | 2 | — |
| Lumber & Composites › Pressure Treated Lumber | A value of Treatment ("Pressure-treated") on sawn timber. | 2 | A treatment, not another product. |
| Lumber & Composites › Fencing & Gates, Wall Panelling | Shortcut groups to Fencing & gates and Wall panels in Building Materials. | 2 | Building Materials owns them. |
| Lumber & Composites › Boards Planks & Panels, Dimensional Lumber & Studs, Plywood, Decking | Groups of Lumber & Composites. | 1 | — |
| Floors & Area Rugs › Stair Parts | Group Stair parts (treads, risers, balusters, handrails, newel posts). | 2 | — |
| Floors & Area Rugs › Garage Flooring, Exercise & Gym Flooring | Group Rubber & garage flooring. | 2 | The same rubber and PVC tiles serve both. |
| Floors & Area Rugs › Hybrid Resilient Flooring | Subgroup Hybrid & SPC flooring under Laminate & wood flooring. | 2 | Sold and laid like laminate (click-lock). |
| Floors & Area Rugs › Underfloor Heating | Shortcut group to the underfloor heating in Heating & Cooling. | 2 | Heating & Cooling owns it. |
| Floors & Area Rugs › Area Rugs & Mats, Carpet & Carpet Tile, Flooring Tools & Accessories, Laminate Flooring, Tile, Vinyl Flooring, Wood Flooring | Groups of Floors & Area Rugs. | 1 | — |
| Electrical › Solar Power | Group Solar power (panels; inverters and charge controllers), with a shortcut to storage batteries. | 2 | — |
| Electrical › Fire Safety | Group Fire safety (smoke and gas detectors; extinguishers and fire blankets). | 2 | — |
| Electrical › Home Security Systems | Group Security systems (video surveillance; alarms, intercoms and doorbells). | 2 | Smart Home (batch 5) gets a shortcut to it; smart Wi-Fi devices live there. |
| Electrical › Batteries & Chargers | Group Batteries & chargers (household and storage batteries, chargers, power banks). | 2 | Power-tool batteries stay in Tools. |
| Electrical › Home Electronics | Group Home electronics (TV mounts and antennas; HDMI, USB and audio cables). | 2 | — |
| Electrical › Electrical Tools & Accessories | Group Electrical tools & testers (testers and multimeters; strippers and crimpers). | 2 | — |
| Electrical › Light Bulbs | Shortcut group to the light bulbs in Lighting & Ceiling Fans. | 2 | Lighting owns lamps. |
| Electrical › Generators | Shortcut to Outdoor Power Equipment's generators. | 5 | — |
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
| Tools › Apparel & Safety Gear | Shortcut group to Safety Supplies. | 4 | Safety Supplies owns protective gear. |
| Tools › Welding & Soldering | Shortcut group to Fabricating. | 3 | Fabricating owns welding. |
| Tools › Generators | Shortcut group to Outdoor Power Equipment. | 5 | — |
| Tools › Power Tools, Power Tool Accessories, Hand Tools, Tool Storage | Groups of Tools. | 1 | — |
| Shop All, Gift Cards, Holiday Tool Deals, Tools Savings, Paint Selector, Need Help building your Deck & Fence? | Not catalog sections. | — | Store links, not products. |

## The batch 2 categories

Where the store list's sections of the batch 2 categories went. Every category also lists Shop All, promotions, gift cards or services: store links, not products, so they are not catalog sections.

| Source name | Becomes | Batch | Reason |
|---|---|---|---|
| Hardware › Door Hardware | Group Door hardware (handles; locks and cylinders; hinges; closers, stops and viewers). | 2 | Doors & Windows gets a shortcut to it. |
| Hardware › Window Hardware | Group Window hardware. | 2 | Doors & Windows gets a shortcut to it. |
| Hardware › Cabinet & Drawer Hardware | Group Cabinet & drawer hardware (handles and knobs; furniture hinges; drawer slides; legs, lifts and connectors). | 2 | Kitchen gets a shortcut to it. |
| Hardware › Gate Hardware, Garage Door Hardware | Group Gate & garage door hardware. | 2 | The gates and garage doors themselves are in Building Materials and Doors & Windows. |
| Hardware › Angles, Clips & Straps, Joist Hangers, Post Bases & Caps, Braces & Mending Plates | Group Brackets & timber connectors. | 2 | One group: the same perforated steel connectors, told apart by a kind field. |
| Hardware › Hooks | Group Hooks & hangers. | 2 | — |
| Hardware › Safety & Security | Group Padlocks & safes. | 2 | Alarms and cameras are Electrical's security systems. |
| Hardware › Mailbox, Posts & Address | Group Mailboxes & house numbers. | 2 | — |
| Hardware › Weather Stripping | Shortcut group to the seals in Doors & Windows. | 2 | Doors & Windows owns them. |
| Hardware › Bathroom Accessories & Hardware | Shortcut group to the bathroom accessories in Bath. | 2 | Bath owns them. |
| Hardware › Fasteners | Shortcut group to Fastening & Joining. | 3 | Fastening & Joining owns fasteners. |
| Hardware › Specialty Hardware | Group Industrial hardware (casters and wheels, latches, gas springs, magnets, machine handles). | 3 | — |
| Hardware › Metal Sheets & Rods | Raw Materials (non-ferrous and stainless stock); steel sheet is in Building Materials. | 3 | — |
| Hardware › Chains & Ropes | Shortcut group to Suspending. | 4 | Suspending owns chain and rope. |
| Hardware › Curtain Rods & Hardware | Shortcut to Blinds & Window Coverings' curtain rails and rods. | 5 | — |
| Hardware › Boat Docks & Hardware | Not carried. | — | Not sold here; an odd item goes to the catch-all. |
| Heating & Cooling › Air Conditioners, Mini Split Air Conditioners & Heat Pumps | Subgroup Air conditioners & heat pumps, with a kind field (wall split, multi-split, floor-ceiling, cassette, ducted, portable, window, heat pump). | 2 | One subgroup: buyers compare them by size and room area. |
| Heating & Cooling › Air Conditioner Accessories | Subgroup Air conditioner accessories. | 2 | — |
| Heating systems (not a store section) | Group Heating systems: boilers, radiators, valves and accessories, underfloor heating, thermostats, with shortcuts to the water heaters and circulation pumps in Plumbing. | 2 | Homes here are heated by boilers and radiators; the change log's plan for the category names them. |
| Heating & Cooling › Thermostats | Subgroup Thermostats & controllers. | 2 | — |
| Heating & Cooling › Indoor Heaters, Outdoor Heaters | Subgroups Heaters and Patio & outdoor heaters. | 2 | — |
| Heating & Cooling › Fireplaces & Stoves | Subgroup Fireplaces & stoves, chimney pipes included. | 2 | Décor & Furniture lists it too; it has one place, here. |
| Heating & Cooling › Ventilation & Ductwork, Bathroom Fans, Heat Recovery Ventilators | Group Ventilation (exhaust fans; ducts and grilles; heat recovery and supply units). | 2 | Building Materials and Bath get shortcuts to it. |
| Heating & Cooling › Air Purifiers & Filters, Humidifiers, Dehumidifiers | Group Air quality (air purifiers and filters; humidifiers and dehumidifiers). | 2 | — |
| Heating & Cooling › Portable Fans | Subgroup Portable fans. | 2 | — |
| Heating & Cooling › Ceiling Fans | Shortcut to the ceiling fans in Lighting & Ceiling Fans. | 2 | Lighting & Ceiling Fans owns them, by its name. |
| Heating & Cooling › Air & Furnace Filters | Shortcut group to Filtering's HVAC filters. | 4 | HVAC filters are the industrial Filtering category's. |
| Lighting & Ceiling Fans › Light Bulbs | Subgroup Light bulbs, with a kind field (LED, filament, LED tube, halogen, fluorescent, incandescent). | 2 | Electrical gets a shortcut to it. |
| Lighting & Ceiling Fans › Smart Lighting & Ceiling Fans | Subgroup Smart lighting; smart ceiling fans are ceiling fans. | 2 | Smart Home (batch 5) gets a shortcut to it. |
| Lighting & Ceiling Fans › Ceiling Lights, Wall & Vanity Lights, Lamps & Shades | Subgroups of Indoor lighting. | 2 | — |
| Lighting & Ceiling Fans › Commercial Lighting | Subgroup Office & commercial lighting (LED panels, linear and damp-proof lights). | 2 | High-bay, flood and explosion-proof lights come with the industrial Lighting groups (batch 3). |
| Lighting & Ceiling Fans › Under Cabinet Lighting | Group LED strips & cabinet lights. | 2 | Cabinets here are lit with LED strips. |
| Lighting & Ceiling Fans › Outdoor Lighting | Group Outdoor lighting (floodlights; garden and wall lights). | 2 | Outdoor Living & Patio (batch 5) gets a shortcut to it. |
| Lighting & Ceiling Fans › Ceiling Fans | Group Ceiling fans. | 2 | — |
| Lighting & Ceiling Fans › Lighting Parts & Accessories | Group Lighting parts & accessories. | 2 | — |
| Lighting & Ceiling Fans › Lighting by Room | Not a catalog section. | — | Store navigation. |
| Bath › Toilets, Toilet Seats & Bidets, Bathroom Sinks, Bathtubs & Showers, Bathroom Faucets & Shower Heads | Shortcut group Toilets, basins & showers, to Plumbing's fixtures (bidets included). | 2 | Plumbing owns the fixtures. |
| Bath › Bathroom Vanities, Bathroom Cabinets, Shelves & Storage | Group Bathroom furniture (vanity units; cabinets and shelves; mirrors). | 2 | — |
| Bath › Bathroom Accessories & Hardware, Independent Living for Bath | Group Bathroom accessories (accessories, grab bars and shower seats included; heated towel rails). | 2 | Hardware gets a shortcut to it. |
| Bath › Bathroom Fans | Shortcut group to the exhaust fans in Heating & Cooling. | 2 | Heating & Cooling owns ventilation. |
| Bath › Laundry Sinks & Faucets | The sinks and taps in Plumbing. | 1 | — |
| Bath › Bathroom Collection | Not a catalog section. | — | A store collection. |
| Kitchen › Kitchen Cabinets & Drawers, Kitchen Island & Carts | Group Kitchen furniture (units and sets; islands and carts). | 2 | — |
| Kitchen › Countertops | Group Countertops & splashbacks. | 2 | — |
| Kitchen › Kitchen Storage & Organization | Group Kitchen storage. | 2 | Storage & Organization (batch 5) gets a shortcut to it. |
| Kitchen › Kitchen & Bar Sinks, Kitchen & Bar Faucets, Water Dispensers & Filtration Systems, Kitchen & Sink Accessories | Group Sinks, taps & filters: shortcuts to Plumbing, and the sink accessories. | 2 | Plumbing owns sinks, taps and filters. |
| Kitchen › Cabinet & Drawer Hardware | Shortcut group to the cabinet hardware in Hardware. | 2 | Hardware owns it. |
| Kitchen › Cooking & Food Preparation | Shortcut group to Appliances' cooking appliances. | 5 | Appliances owns them. |
| Kitchen › Laundry Sinks & Faucets, Independent Living | The sinks and taps in Plumbing; grab bars are in Bath. | 1, 2 | — |
| Kitchen › Kitchen Project Estimator, Kitchen Design Services | Not catalog sections. | — | Services. |
| Doors & Windows › Interior & Closet Doors | Group Interior doors (doors; frames, casings and extensions). | 2 | — |
| Doors & Windows › Exterior Doors | Group Entrance doors. | 2 | — |
| Doors & Windows › Windows, Skylights | Group Windows (windows and balcony doors; sills and reveals; roof windows). | 2 | — |
| Doors & Windows › Garage Doors & Openers | Group Garage doors & openers. | 2 | — |
| Doors & Windows › Door & Window Screens, Exterior Shutters | Group Screens & shutters (insect screens; roller shutters). | 2 | Roller shutters are the shutters used here. |
| Doors & Windows › Weather Stripping | Group Seals & thresholds. | 2 | Hardware gets a shortcut to it. |
| Doors & Windows › Door Hardware, Window Hardware | Shortcut groups to Hardware. | 2 | Hardware owns them. |
| Doors & Windows › Door & Window Moulding | Frames, casings and extensions with the interior doors; decorative mouldings in Building Materials. | 2 | Door casings are sold with the doors. |
| Doors & Windows › Window Coverings | Shortcut group to Blinds & Window Coverings. | 5 | — |
| Doors & Windows › Awnings | Shortcut to Sheds & Outdoor Structures' awnings. | 5 | Listed there too. |
| Doors & Windows › Custom Doors & Windows Consultation | Not a catalog section. | — | A service. |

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
