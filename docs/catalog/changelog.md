# Catalog change log

This log traces every name in the brief's source catalog (Part 1) to where it sits in this catalog, with the reason. It is written by hand, alongside the data files, and `pnpm catalog:docs` copies it into `docs/catalog/`.

Batch 1 is written and decided. Later batches are **planned**: the placement shown is the intent. It is settled, and this log updated, when that batch is written and the owner reviews it.

## How names were placed

- **One product type, one place.** A product is classified one way only. Where a category appears in both departments (Hardware, Heating & Cooling, Lighting, Plumbing, Electrical, Tools), the shared product types live where they fit better. The other department gets *shortcut* groups that lead to them, next to the product types only it carries.
- **A shortcut needs its target loaded.** A shortcut can only point at a batch that is approved at the same time. Shortcuts into batch 1 are added with the later batch that needs them.
- **Names are normalized, never dropped.** Store-section words ("Centre") are removed, and a name that misleads in Tajikistan is renamed. The source name stays in this log.
- **Old links keep working.** The 9 categories StroyBazaar sold before the catalog keep their ids as nodes of the new tree (see the last section).

## Batches

| Batch | Categories | Status |
|---|---|---|
| 1 | Building Materials, Floors & Area Rugs, Paint, Lumber & Composites, Plumbing, Electrical, Tools | Written; covers everything sold today |
| 2 | Bath, Kitchen, Doors & Windows, Hardware (home), Heating & Cooling (home), Lighting & Ceiling Fans | Planned |
| 3 | Industrial core: Fastening & Joining; Pipe, Tubing, Hose & Fittings; Electrical Power & Control; Flow & Level Control; Pressure & Temperature Control; Power Transmission; Raw Materials; Sealing; Lubricating; Abrading & Polishing; Sawing & Cutting; Measuring & Inspecting; Fabricating; Hand Tools, Hardware, Heating & Cooling and Lighting (industrial) | Planned |
| 4 | Industrial supplies: Safety Supplies, Material Handling, Pulling & Lifting, Suspending, Filtering, Shipping, Office Supplies & Signs, Furniture & Storage, Facility & Grounds, Plumbing & Janitorial | Planned |
| 5 | Home and outdoor living: Appliances, Blinds & Window Coverings, Christmas, Cleaning, Décor & Furniture, Lawn & Garden Centre, Outdoor Living & Patio, Outdoor Power Equipment, Sheds & Outdoor Structures, Storage & Organization, Smart Home, Snow & Ice Removal | Planned |

## A. Industrial & MRO Supplies

Department `industrial-mro`, "Industrial & MRO Supplies".

| Source name | Becomes | Batch | Reason |
|---|---|---|---|
| Abrading & Polishing | Category. Abrasive belts, wheels, polishing compounds and industrial abrasives. Shortcut group to the cutting and grinding discs and sanding sheets in Tools. | planned, batch 3 | Discs and sheets for hand-held power tools are bought with the tools, so Tools owns them. |
| Electrical Power & Control | Category. Motor control (contactors, starters, drives), relays and timers, industrial power distribution, transformers. Shortcut groups to Wire & cable and Circuit protection in Electrical. | planned, batch 3 | Pairs with home Electrical (spec: categories in both departments). Cable and breakers are the same products on both sides, so Electrical owns them. |
| Fabricating | Category. Welding machines, electrodes and wire, cutting torches, welding protection. | planned, batch 3 | Welding is its own trade. Tools gets a shortcut group to welding machines once batch 3 is approved. |
| Facility & Grounds | Category. Entrance matting, traffic and parking control, site maintenance. Shortcut groups to Lawn & Garden and Snow & Ice Removal. | planned, batch 4 | Keeps facility upkeep together; garden and snow products live in the home categories where most buyers look. |
| Fastening & Joining | Category. Bolts, screws, nuts, washers, anchors, nails, rivets, threaded rod. | planned, batch 3 | The single owner of fasteners. Home Hardware gets a shortcut group to it. |
| Filtering | Category. Air and HVAC filters, industrial liquid filters. Shortcut group to the household water filters in Plumbing. | planned, batch 4 | Household water filters are sold by plumbing suppliers, so Plumbing owns them. |
| Flow & Level Control | Category. Industrial valves, process pumps, level sensors and switches. Shortcut groups to the valves and water pumps in Plumbing. | planned, batch 3 | Household water valves and pumps belong to Plumbing; industrial process equipment stays here. |
| Furniture & Storage | Category. Shelving and racking, workbenches, tool and storage cabinets, lockers. | planned, batch 4 | Overlaps home Storage & Organization; heavy shelving lives here and home storage gets a shortcut. |
| Hand Tools | Merged. General hand tools are the Hand tools group of Tools (`tools`). The industrial department gets a Hand Tools category with the industrial-only tools (insulated, non-sparking, torque) and shortcut groups into Tools. | 1 (merge); planned, batch 3 (industrial category) | Pairs with home Tools (spec: categories in both departments). A hammer is one product type, whichever department a buyer starts from. |
| Hardware | Category, industrial only: casters and wheels, latches, gas springs, magnets, machine handles and knobs. Shortcut groups to home Hardware. | planned, batch 3 | Same name in both lists (spec: categories in both departments). Door, cabinet and furniture hardware lives in home Hardware. |
| Heating & Cooling | Category, industrial only: unit heaters, industrial fans and blowers, HVAC parts and refrigerants. Shortcut groups to home Heating & Cooling. | planned, batch 3 | Same name in both lists. Air conditioners, boilers and radiators are bought for buildings, so home Heating & Cooling owns them. |
| Lighting | Category, industrial only: high-bay, flood, explosion-proof and emergency lighting. Shortcut group to the lamps in Lighting & Ceiling Fans. | planned, batch 3 | Pairs with home Lighting & Ceiling Fans, which owns lamps and indoor fixtures. |
| Lubricating | Category. Oils, greases, lubrication equipment. | planned, batch 3 | No overlap. |
| Material Handling | Category. Hand trucks, carts, pallet trucks, containers and bins. Shortcut group to the wheelbarrows and concrete mixers in Tools. | planned, batch 4 | Wheelbarrows and mixers are bought for building sites with the tools, so Tools owns them. |
| Measuring & Inspecting | Category. Precision measuring (calipers, micrometers, gauges) and test instruments (multimeters, thermometers, moisture meters). Shortcut group to the measuring and layout tools in Tools. | planned, batch 3 | Tape measures, levels and laser levels are site tools and live in Tools. |
| Office Supplies & Signs | Category. Office supplies, safety and information signs, labels. | planned, batch 4 | No overlap. |
| Pipe, Tubing, Hose & Fittings | Category. Rubber, hydraulic and pneumatic hose, tubing, industrial fittings and couplings. Shortcut groups to the pipes and fittings in Plumbing. | planned, batch 3 | Water, heating and gas pipes (PP-R, PE, metal-plastic, steel water-gas) are bought by plumbers, so Plumbing owns them. |
| Plumbing & Janitorial | Split. The plumbing half merges into Plumbing (`plumbing`). The industrial department keeps a Janitorial category (commercial cleaning, restroom and waste supplies) with a shortcut group to Plumbing. | 1 (merge); planned, batch 4 (Janitorial) | Pairs with home Plumbing (spec: categories in both departments). The two halves are different trades. |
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

Department `home-improvement`, "Home Improvement & Building Supplies". It comes first in the navigation: every category sold today lives here.

| Source name | Becomes | Batch | Reason |
|---|---|---|---|
| Appliances | Category. Large and small household appliances. Shortcut group to the water heaters in Plumbing. | planned, batch 5 | Water heaters are installed by plumbers, so Plumbing owns them. |
| Bath | Category. Bathroom furniture, mirrors and accessories. Shortcut groups to the toilets, sinks, bathtubs, showers and faucets in Plumbing. | planned, batch 2 | In Tajikistan "сантехника" covers fixtures and pipes alike and the same suppliers sell both, so Plumbing owns the fixtures. |
| Blinds & Window Coverings | Category. Blinds, curtains and rails, shutters. | planned, batch 5 | No overlap. |
| Building Materials | Category `building-materials`: cement and concrete, masonry, rebar and steel, drywall and plaster, insulation, roofing, siding and facades, waterproofing, adhesives, sealants and dry mixes, aggregates. | 1 | Holds the old Cement, Rebar and Bricks & blocks categories. Roofing (a brief Part 6 domain, not a source name) is a group here. |
| Christmas | Renamed **New Year & Holidays**. Category: decorations, trees, lights, gifts. | planned, batch 5 | The winter holiday in Tajikistan is New Year; the products are the same. |
| Cleaning | Category. Household cleaning products and tools. | planned, batch 5 | Commercial cleaning is the industrial Janitorial category; each gets a shortcut to the other's shared products. |
| Décor & Furniture | Category. Home furniture, décor, mirrors, rugs other than floor coverings. | planned, batch 5 | Floor rugs live in Floors & Area Rugs. |
| Doors & Windows | Category. Interior and entry doors, windows, frames, sills, garage doors. | planned, batch 2 | Door locks and handles live in home Hardware, with a shortcut. |
| Electrical | Category `electrical`: wire and cable, wiring devices (sockets, switches), circuit protection and distribution boards, cable management, extension leads, electrical installation supplies. | 1 | The old Electrical category. Lamps and fixtures go to Lighting & Ceiling Fans (batch 2); industrial controls go to Electrical Power & Control (batch 3). |
| Floors & Area Rugs | Category `floors`: tile (group `tiles`), laminate, vinyl and linoleum, wood flooring, carpet and rugs, underlay, flooring accessories. | 1 | The old Tiles category becomes the Tile group. |
| Hardware | Category. Door, cabinet and furniture hardware, locks, hooks and hangers, shelf brackets, house numbers. Shortcut group to Fastening & Joining. | planned, batch 2 | Same name in both lists; the industrial side keeps industrial hardware only. |
| Heating & Cooling | Category. Air conditioners, heaters, boilers, radiators, underfloor heating, ventilation. | planned, batch 2 | Same name in both lists; this side owns building heating and cooling. |
| Kitchen | Category. Kitchen cabinets, countertops, kitchen storage. Shortcut group to the kitchen sinks and faucets in Plumbing. | planned, batch 2 | Same reason as Bath. |
| Lawn & Garden Centre | Renamed **Lawn & Garden**. Category: garden tools, watering and irrigation, plants and seeds, fertilizers, fencing for gardens. | planned, batch 5 | "Centre" is a store-section word. |
| Lighting & Ceiling Fans | Category. Lamps and bulbs, indoor fixtures, outdoor lights, ceiling fans. | planned, batch 2 | Owns lamps and indoor lighting; the industrial Lighting category keeps industrial fixtures. |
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
