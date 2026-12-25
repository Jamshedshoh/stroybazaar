# Product Categorization & P1--P6 Product Classification Catalog

## Revision, 25 December 2026: the owner's decisions

These decisions change the brief below, and the text has been updated to match:

-   **Three levels: Category → Group → Subgroup.** A product is listed in a subgroup.
-   **No departments.** The two source lists (A and B below) merge into
    one list of categories. The categories both lists name become one
    category each: Hardware, Heating & Cooling, Lighting (into Lighting &
    Ceiling Fans), Hand Tools (into Tools), and Plumbing & Janitorial
    (into Plumbing, and Cleaning for janitorial supplies).
-   **No subgroups.** The supplier writes each product's title and
    description. The subgroup's P1--P6 fields describe the product;
    where kinds within a subgroup matter to buyers, a choice field tells
    them apart (Cement type, Cable type, Head type).
-   **Every category of both lists is written.** Part 1C adds the source
    store's subcategories for the home list. The owner reviews each
    content batch before it goes live.


## Master instruction for Claude

## Objective

Create a complete, supplier-ready product categorization and product
classification catalog for a multi-vendor marketplace focused on
construction materials, building supplies, tools, hardware, industrial
supplies, and home improvement products.

**Do not design SQL tables, database schemas, APIs, backend
architecture, or software implementation.** The deliverable is the
actual categorization and the complete list of product labels, selectable
values, and examples that suppliers will use to classify products and
that buyers will use to filter products.

The output must be comprehensive, practical, consistent, and suitable
for direct use in a marketplace.

------------------------------------------------------------------------

# Part 1 --- Required categorization hierarchy

Use this exact hierarchy:

**Category → Group → Subgroup**

Definitions:

-   **Category:** A major product family, the top of the catalog.
-   **Group:** A more specific family of related products.
-   **Subgroup:** The classification a supplier selects for an
    individual listing. It carries the listing's P1--P6 fields (shared
    ones are inherited from its group and category).

Every subgroup must belong to one clear path through the hierarchy, and
every product to one subgroup.
Do not skip levels. Where a level is not meaningful, propose a
consistent approach and explain it rather than inventing confusing or
duplicate nodes.

## Source category lists

The two lists below come from the source store's two departments. There
are no departments in this catalog: the lists merge into one list of
categories (see the revision above).

Use the following source catalog as the starting point. Preserve the
user's intended coverage. Normalize spelling, naming, duplicates,
overlaps, and misplaced items where necessary, but list any proposed
changes separately with a brief reason. Do not silently delete
categories.

### A. Industrial & MRO Supplies

-   Abrading & Polishing
-   Electrical Power & Control
-   Fabricating
-   Facility & Grounds
-   Fastening & Joining
-   Filtering
-   Flow & Level Control
-   Furniture & Storage
-   Hand Tools
-   Hardware
-   Heating & Cooling
-   Lighting
-   Lubricating
-   Material Handling
-   Measuring & Inspecting
-   Office Supplies & Signs
-   Pipe, Tubing, Hose & Fittings
-   Plumbing & Janitorial
-   Power Transmission
-   Pressure & Temperature Control
-   Pulling & Lifting
-   Raw Materials
-   Safety Supplies
-   Sawing & Cutting
-   Sealing
-   Shipping
-   Suspending

Treat these as categories of the one list. If a category should be a
group of another category instead, explain the proposed placement and
preserve the original term in a change log.

### B. Home Improvement & Building Supplies

-   Appliances
-   Bath
-   Blinds & Window Coverings
-   Building Materials
-   Christmas
-   Cleaning
-   Décor & Furniture
-   Doors & Windows
-   Electrical
-   Floors & Area Rugs
-   Hardware
-   Heating & Cooling
-   Kitchen
-   Lawn & Garden Centre
-   Lighting & Ceiling Fans
-   Lumber & Composites
-   Outdoor Living & Patio
-   Outdoor Power Equipment
-   Paint
-   Plumbing
-   Sheds & Outdoor Structures
-   Storage & Organization
-   Smart Home
-   Tools
-   Snow & Ice Removal

Treat these as categories of the one list. Normalize overlaps with
list A while keeping the relevant product distinctions.

### C. Subcategories of list B (the source store's)

The owner's list of each home category's subcategories, as candidate
groups and subgroups. Left out as store navigation rather than
products: "Shop All", promotions and deals (Boxing Week, Appliance
Promotions, Kitchen Promotions, Holiday Tool Deals, Tools Savings,
Smart Savings, Halloween Clearance, Holiday Power Essentials, Featured
Power Equipment Combos, Popular Patio Trends), services and guides
(Appliance Delivery FAQ, Custom Doors & Windows Consultation, Kitchen
Project Estimator, Kitchen Design Services, Paint Selector, Need Help
building your Deck & Fence?), Gift Cards, Bathroom Collection, Lighting
by Room and View All Storage & Organization. A subcategory listed under
several categories lives in one place and is linked from the others.

-   **Appliances:** Cooktops; Dishwashers; Freezers & Ice Makers;
    Garbage Disposers & Accessories; Heating, Cooling & Air Quality;
    Kitchen Packages; Microwaves; Parts & Accessories; Ranges; Range
    Hoods; Refrigerators; Small Appliances; Vacuums & Carpet Cleaners;
    Wall Ovens; Washers & Dryers; Water Heaters; Wine and Beverage
    Coolers.
-   **Bath:** Bathroom Faucets & Shower Heads; Bathroom Vanities;
    Toilets, Toilet Seats & Bidets; Bathtubs & Showers; Bathroom
    Accessories & Hardware; Bathroom Sinks; Bathroom Cabinets, Shelves &
    Storage; Laundry Sinks & Faucets; Independent Living for Bath;
    Bathroom Fans.
-   **Blinds & Window Coverings:** Blinds & Shades; Curtains & Drapes;
    Curtain Rods & Hardware; Window Film.
-   **Building Materials:** Decking; Concrete, Cement & Masonry;
    Moulding & Millwork; Wall Panelling; Insulation; Lumber &
    Composites; Ceiling Tiles & Accessories; Drywall; Fencing & Gates;
    Ladders & Scaffolding; Siding; Roofing & Gutters; Plexiglass &
    Acrylic Sheets; Ventilation & Ductwork.
-   **Christmas:** Outdoor Christmas Decorations; Christmas Trees;
    Christmas Lights; Indoor Christmas Décor; Christmas Wreaths &
    Garlands; Christmas Ornaments & Tree Toppers.
-   **Cleaning:** Household Cleaners; Cleaning Tools; Laundry; Floor
    Cleaners; Air Fresheners; Garbage & Recycling; Cleaning Supplies &
    Accessories.
-   **Décor & Furniture:** Christmas; Crafts & Hobbies; Furniture; Area
    Rugs & Mats; Bedding; Ceiling Tiles & Accessories; Fireplaces &
    Stoves; Home Décor Accents; Paint; Storage & Organization; Wallpaper
    & Supplies; Window Coverings; Wall Panelling.
-   **Doors & Windows:** Interior & Closet Doors; Exterior Doors;
    Windows; Garage Doors & Openers; Door & Window Screens; Weather
    Stripping; Exterior Shutters; Skylights; Awnings; Door & Window
    Moulding; Door Hardware; Window Hardware; Window Coverings.
-   **Electrical:** Batteries & Chargers; Dimmers, Switches & Outlets;
    Electrical Boxes, Conduit & Fittings; Extension Cords & Surge
    Protectors; Fire Safety; Home Electronics; Home Security Systems;
    Light Bulbs; Power Distribution; Wall Plates; Wire; Electrical Tools
    & Accessories; Solar Power; Generators.
-   **Floors & Area Rugs:** Area Rugs & Mats; Carpet & Carpet Tile;
    Exercise & Gym Flooring; Flooring Tools & Accessories; Garage
    Flooring; Hybrid Resilient Flooring; Laminate Flooring; Stair Parts;
    Tile; Underfloor Heating; Vinyl Flooring; Wood Flooring.
-   **Hardware:** Fasteners; Door Hardware; Boat Docks & Hardware; Gate
    Hardware; Cabinet & Drawer Hardware; Mailbox, Posts & Address;
    Weather Stripping; Metal Sheets & Rods; Chains & Ropes; Angles,
    Clips & Straps; Window Hardware; Bathroom Accessories & Hardware;
    Hooks; Curtain Rods & Hardware; Post Bases & Caps; Joist Hangers;
    Garage Door Hardware; Braces & Mending Plates; Safety & Security;
    Specialty Hardware.
-   **Heating & Cooling:** Indoor Heaters; Outdoor Heaters; Mini Split
    Air Conditioners & Heat Pumps; Thermostats; Air & Furnace Filters;
    Air Purifiers & Filters; Bathroom Fans; Ceiling Fans;
    Dehumidifiers; Fireplaces & Stoves; Humidifiers; Heat Recovery
    Ventilators; Air Conditioners; Air Conditioner Accessories; Portable
    Fans; Ventilation & Ductwork.
-   **Kitchen:** Kitchen Cabinets & Drawers; Countertops; Kitchen & Bar
    Sinks; Kitchen & Bar Faucets; Cabinet & Drawer Hardware; Kitchen
    Island & Carts; Cooking & Food Preparation; Kitchen Storage &
    Organization; Kitchen & Sink Accessories; Water Dispensers &
    Filtration Systems; Laundry Sinks & Faucets; Independent Living.
-   **Lawn & Garden Centre:** Plants, Trees & Flowers; Planters & Plant
    Stands; Watering & Irrigation; Lawn & Garden Tools; Vegetable &
    Fruit Plants; Soil & Soil Enhancers; Indoor Plants; Trees & Shrubs;
    Plant Care; Landscaping; Lawn & Grass Care; Lawn Fertilizer; Seeds &
    Accessories; Weed Control; Pest & Insect Control; Composting;
    Hydroponics; Artificial Grass.
-   **Lighting & Ceiling Fans:** Smart Lighting & Ceiling Fans; Outdoor
    Lighting; Ceiling Lights; Wall & Vanity Lights; Ceiling Fans; Light
    Bulbs; Lamps & Shades; Commercial Lighting; Under Cabinet Lighting;
    Lighting Parts & Accessories.
-   **Lumber & Composites:** Boards Planks & Panels; Dimensional Lumber
    & Studs; Wall Panelling; Plywood; Decking; Pressure Treated Lumber;
    Shims; Fencing & Gates; Engineered Wood Products.
-   **Outdoor Living & Patio:** Outdoor Heating; Snow Removal Equipment
    & Supplies; Sheds & Outdoor Structures; Outdoor Cleaners; Patio
    Furniture & Shade Structures; Outdoor Cooking & BBQs; Lawn & Garden
    Centre; Playsets & Recreation; Outdoor Décor; Landscaping; Decking;
    Fencing & Gates; Outdoor Lighting; Outdoor Animal Supplies.
-   **Outdoor Power Equipment:** Snowblowers; Power Shovels; Chainsaws;
    Leaf Blowers; Pressure Washers; Trimmers & Edgers; Tillers &
    Cultivators; Wood Chippers; Pole Saws; Lawn Mowers; Riding Lawn
    Mowers; Generators; Log Splitters; Combo Kits; Outdoor Power
    Equipment Parts & Accessories.
-   **Paint:** Adhesives & Sealants; Concrete & Garage Floor Finishes;
    Decorative & Craft Paint; Exterior Paints & Coatings; Exterior Wood
    Stains and Finishes; Interior Paints; Interior Stains & Finishes;
    Paint Supplies, Tools & Applicators; Primers; Spray Paint;
    Waterproofing & Sealers.
-   **Plumbing:** Water Heaters; Plumbing Repair Parts; Pipe & Fittings;
    Plumbing Valves; Plumbing Tools; Pumps; Plumbing Accessories;
    Watering & Irrigation; Pipe Insulation & Fittings; Water Dispensers
    & Filtration Systems; Bathroom Faucets & Shower Heads; Drain
    Openers, Augers & Plungers; Stops, Drains & Drain Plugs.
-   **Sheds & Outdoor Structures:** Sheds; Deck Boxes; Sheds & Outdoor
    Structures Accessories; Carports & Portable Shelters; Greenhouses;
    Awnings; Gazebos; Pergolas; Sun Rooms & Solariums.
-   **Storage & Organization:** Garage Storage & Organization; Shelving
    & Accessories; Storage Bins, Totes & Baskets; Shoe Racks & Storage;
    Decorative Chests, Boxes & Cages; Closet Storage & Organization;
    Laundry Storage; Folding Tables & Chairs; Moving Boxes & Supplies;
    Utility Storage Cabinets; Tool Storage; Kitchen Storage; Bathroom
    Storage; Mudroom & Entryway Organization; Sheds & Outdoor
    Structures; Deck Boxes.
-   **Smart Home:** Smart Electronics; Smart Heating & Cooling; Smart
    Lighting; Smart Switches & Outlets; Home Security; Smart Appliances;
    Smart Kitchen Faucets; Smart Bath; Smart Outdoor; Independent
    Living.
-   **Tools:** Power Tools; Power Tool Accessories; Hand Tools; Tool
    Storage; Woodworking Tools; Generators; Automotive; Air Tools &
    Compressors; Apparel & Safety Gear; Wet/Dry Vacuums & Accessories;
    Welding & Soldering.
-   **Snow & Ice Removal:** Snowblowers; Snowblower Accessories; Snow
    Shovels; Ice Salt Melters & Traction Control; Snow Melting Supplies.

------------------------------------------------------------------------

# Part 2 --- Build out every level of the categorization

For every category above, create all appropriate:

1.  Groups
2.  Subgroups

Do not stop at a few illustrative examples. Build out a comprehensive
catalog across the entire source list.

### Categorization rules

-   Use clear, supplier-understandable names.
-   Subgroups must be specific enough that suppliers can select the
    correct classification, and broad enough that one set of fields
    fits every product in them.
-   Avoid duplicate subgroups in the same path.
-   Where the same product can be sold to different markets, avoid
    unnecessary duplication. Use the correct category
    placement and classification labels to distinguish application or
    industry.
-   Keep product identity separate from product attributes.
-   Do not use brands, SKUs, model numbers, dimensions, colors, or
    technical specifications as catalog nodes unless there is a
    compelling classification reason.
-   Avoid vague subgroups such as "Other" wherever a more useful
    subgroup can be defined.
-   Give each category exactly one "Other / Not listed" subgroup as a
    controlled fallback; a supplier who picks it says what the product
    is, and the catalog team places it.
-   Identify categories that overlap and recommend whether they should
    be merged, cross-listed, or differentiated by intended market.
-   Do not confuse a product's intended use with what the product is.

### Required categorization output format

For every branch, show the complete path:

``` text
Category
└── Group
    └── Subgroup
```

Example:

``` text
Floors & Area Rugs
└── Tile
    ├── Ceramic & Porcelain Tile
    └── Outdoor Pavers
```

Ceramic or porcelain, floor or wall, are fields of the subgroup
(Material, Application), not further levels.

Another example:

``` text
Fastening & Joining
└── Threaded Fasteners
    ├── Bolts
    ├── Nuts
    └── Threaded Rod
```

Hex head, carriage, flange and anchor bolts are values of the Bolts
subgroup's Head type field.

These examples illustrate the required structure only. Expand the full
catalog substantially.

------------------------------------------------------------------------

# Part 3 --- Product classification labels: P1 through P6

The categorization determines **where the product is listed**. The P1--P6
classification system describes the product through labels and
attributes. Keep these two systems separate.

Each Subgroup must have its own relevant P1--P6 classification
specification; fields its whole group or category shares are defined
there once and inherited.

A product may have multiple labels within each priority family. Do not
assume that every product needs every label.

## P1 --- Product Identity

Purpose: Identify exactly what the product is and distinguish it from
similar products.

Possible labels and values:

-   Product Title: written by the supplier (Portland cement M500 D0,
    50 kg), not a field
-   Kind: a choice field where kinds within a subgroup matter to buyers
    (Cement type, Cable type, Head type)
-   Product Form: Powder, Liquid, Sheet, Roll, Coil, Bar, Rod, Plate,
    Block, Board, Panel, Tube, Pipe, Wire, Cable, Granule, Pellet, Paste
-   Product Style / Design: Standard, Decorative, Architectural,
    Industrial, Commercial
-   Product Configuration: Single, Kit, Set, Assembly, System,
    Replacement Part, Accessory
-   Product Grade / Series: Manufacturer-defined or recognized
    grade/series
-   Product Model: Manufacturer model designation, where applicable

P1 rules: - Product identity labels should be mandatory when needed to
distinguish the product. - Do not use a generic label when a specific
field exists. - Do not repeat the subgroup as a field unless it is
useful as a listing field.

## P2 --- Material & Composition

Purpose: Describe what the product is made from and its composition or
surface treatment.

Possible labels and values:

-   Primary Material: Steel, Stainless Steel, Aluminum, Copper, Brass,
    Bronze, Iron, Cast Iron, PVC, CPVC, PEX, HDPE, ABS, Concrete,
    Cement, Gypsum, Wood, Plywood, MDF, OSB, Ceramic, Porcelain, Natural
    Stone, Glass, Rubber, Silicone, EPDM, Nylon, Polyester, Fiberglass,
    Carbon Fiber
-   Material Grade: Applicable recognized grades, such as 304 Stainless
    Steel, 316 Stainless Steel, A36 Steel, Grade 2, Grade 5, Grade 8
-   Material Composition: Solid, Composite, Alloy, Reinforced,
    Fiber-Reinforced, Recycled Content
-   Coating: Galvanized, Hot-Dip Galvanized, Zinc-Plated, Powder-Coated,
    Anodized, Painted, PVC-Coated, Epoxy-Coated
-   Surface Finish: Matte, Glossy, Polished, Brushed, Satin, Textured,
    Mill Finish
-   Color: Black, White, Gray, Silver, Bronze, Brown, Red, Blue, Green,
    Clear, Natural, Manufacturer-specific color
-   Recycled Content: None, Contains Recycled Material, 100% Recycled,
    or a measured percentage where supported

P2 rules: - Only show material choices relevant to the Subgroup. -
Distinguish base material from coating and surface finish. - Allow
"Other" only with a supplier-provided value subject to review when
appropriate.

## P3 --- Application & Usage

Purpose: Describe where, how, and for what purpose the product is used.

Possible labels and values:

-   Application: Structural, Roofing, Flooring, Wall, Ceiling, Plumbing,
    Drainage, Electrical, HVAC, Fire Protection, Landscaping, Paving,
    Fencing, Insulation, Waterproofing, Fastening, Fabrication,
    Maintenance, Repair
-   Installation Location: Indoor, Outdoor, Both, Underground, Above
    Ground, Below Grade, Exterior, Interior
-   Project Type: Residential, Commercial, Industrial, Institutional,
    Infrastructure, Agricultural
-   Use Environment: General Purpose, Heavy Duty, Marine, Coastal, High
    Humidity, Corrosive Environment, Food Processing, Cleanroom
-   Installation Method: Surface-Mounted, Recessed, Concealed, Exposed,
    Adhesive, Mechanical Fastening, Welded, Threaded, Press-Fit,
    Solvent-Welded
-   Compatibility: Compatible systems, materials, tools, pipe types,
    fittings, or equipment (use controlled values where possible)

P3 rules: - Use labels to describe genuine applications, not marketing
claims. - A product may have several applications. - Do not infer
suitability that the manufacturer does not specify.

## P4 --- Performance & Properties

Purpose: Describe measurable performance, operating limits, and
functional characteristics.

Possible labels and attributes include:

-   Strength: Tensile Strength, Compressive Strength, Yield Strength,
    Shear Strength, Load Capacity
-   Durability: Service Life, Abrasion Resistance, Impact Resistance,
    Scratch Resistance
-   Resistance: Corrosion Resistance, Chemical Resistance, UV
    Resistance, Moisture Resistance, Water Resistance, Fire Resistance,
    Heat Resistance, Freeze-Thaw Resistance
-   Thermal: Thermal Conductivity, R-Value, Temperature Range, Heat
    Rating
-   Electrical: Conductivity, Resistance, Insulation Rating, Dielectric
    Strength, Current Capacity
-   Mechanical: Hardness, Flexibility, Torque Rating, Speed Rating,
    Vibration Resistance
-   Fluid Performance: Flow Rate, Pressure Rating, Burst Pressure,
    Vacuum Rating, Leakage Rating
-   Tile / Flooring: Water Absorption, Slip Resistance, Abrasion Class,
    PEI Rating, Breaking Strength
-   Concrete / Cement: Compressive Strength, Set Time, Yield, Air
    Content
-   Paint / Coatings: Coverage, Drying Time, VOC Content, Gloss Level,
    Weather Resistance
-   Filters: Micron Rating, Filtration Efficiency, Flow Capacity
-   Safety: Impact Rating, Flame Spread, Smoke Development, Electrical
    Safety Rating

P4 rules: - Use numeric typed values and units for measurable
properties. - Do not create arbitrary selectable ranges when an exact
numeric value is more useful. - Provide controlled choices for
recognized rating systems. - Distinguish manufacturer-tested values from
supplier-entered estimates.

## P5 --- Technical Classification & Specifications

Purpose: Capture technical dimensions, ratings, connection details, and
other specifications needed to select, install, or replace the product.

Possible labels and attributes:

### Dimensions

-   Length
-   Width
-   Height
-   Thickness
-   Depth
-   Diameter
-   Inside Diameter
-   Outside Diameter
-   Nominal Size
-   Gauge
-   Thread Size
-   Thread Pitch
-   Hole Diameter
-   Mesh Size

### Weight & Quantity

-   Unit Weight
-   Net Weight
-   Package Weight
-   Quantity per Package
-   Pieces per Case
-   Coverage per Package
-   Volume
-   Capacity

### Electrical

-   Voltage
-   Current
-   Wattage
-   Phase
-   Frequency
-   Wire Gauge
-   Number of Conductors
-   Conductor Material
-   Insulation Type
-   Cable Type
-   Connector Type

### Mechanical & Fasteners

-   Drive Type
-   Head Type
-   Thread Type
-   Thread Direction
-   Shank Type
-   Fastener Length
-   Load Rating
-   Torque Rating
-   Mounting Type

### Pipe, Plumbing & Flow

-   Nominal Pipe Size
-   Pipe Schedule
-   Pressure Class
-   Connection Type
-   End Type
-   Thread Standard
-   Flow Rate
-   Operating Pressure
-   Temperature Rating

### HVAC & Equipment

-   Cooling Capacity
-   Heating Capacity
-   Airflow
-   BTU Rating
-   Efficiency Rating
-   Motor Power
-   RPM
-   Fuel Type
-   Filter Size

### Packaging & Commercial Details

-   Packaging Type
-   Package Quantity
-   Unit of Measure
-   Sold By: Each, Box, Bag, Roll, Sheet, Length, Pair, Set, Kit,
    Pallet, Cubic Yard, Linear Foot, Square Foot
-   Minimum Order Quantity
-   Cut-to-Length Availability

P5 rules: - Use the correct unit for each attribute and support unit
conversion where appropriate. - Distinguish nominal size from actual
measured dimensions. - Do not put all technical specifications into one
free-text field. - Only show specifications relevant to the selected
Subgroup.

## P6 --- Standards & Certification

Purpose: Identify compliance with recognized standards, codes,
certifications, and approvals.

Possible labels and values (only where relevant):

-   Standards Organization: ASTM, ANSI, ASME, ISO, CSA, UL, IEC, NFPA,
    AWWA, NSF, API, SAE, AISI, AWS, ICC
-   Standard Number: e.g., ASTM A36, ASTM C150, ANSI A137.1, applicable
    CSA or UL standard
-   Certification: UL Listed, UL Recognized, CSA Certified, NSF
    Certified, ENERGY STAR, GREENGUARD, CE Marking, WaterSense
-   Fire Rating / Classification: Applicable fire-resistance or
    flame-spread classification
-   Building Code Compliance: Applicable local or national code
    references
-   Environmental Certification: Applicable recycled-content,
    low-emission, or environmental certification
-   Safety Certification: Applicable PPE, electrical, machinery, or
    workplace safety certification
-   Documentation: Manufacturer Datasheet, Safety Data Sheet (SDS),
    Certificate of Compliance, Test Report, Installation Manual

P6 rules: - Never claim a certification or standard unless supported by
manufacturer documentation or reliable evidence. - Distinguish "complies
with" from "certified/listed by". - Standards vary by product and
jurisdiction. Show only applicable standards. - Allow multiple standards
and certifications where applicable.

------------------------------------------------------------------------

# Part 4 --- Priority and requirement rules

P1--P6 are classification families, not six mandatory fields for every
product.

For each label/attribute under every Subgroup, assign one
requirement status:

-   **Required:** Supplier must provide it to publish the product.
-   **Conditional Required:** Required only when a condition applies
    (for example, voltage for electrical products).
-   **Recommended:** Strongly encouraged because it improves search and
    comparison.
-   **Optional:** Useful additional information.
-   **System Generated:** Generated from the catalog, units, or platform
    rules rather than entered manually.
-   **Verified Required:** Supplier must provide evidence or
    documentation.

Also assign a priority family P1--P6.

Example:

  -----------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- -----------------
  P1                Subgroup          Required          Ceramic &
                                                        Porcelain Tile

  P2                Material          Required          Porcelain

  P2                Finish            Recommended       Matte, Polished

  P3                Application       Required          Floor, Wall

  P4                Water Absorption  Recommended       Numeric
                                                        percentage

  P4                Slip Resistance   Conditional       Applicable rating
                                      Required          

  P5                Length            Required          24 in

  P5                Width             Required          24 in

  P5                Thickness         Required          10 mm

  P6                Standard          Recommended       ANSI A137.1

  P6                Certification     Verified Required Document upload,
                    Evidence                            if a
                                                        certification is
                                                        claimed
  -----------------------------------------------------------------------

Do not mark every field as Required. Make the requirements realistic for
the specific subgroup.

------------------------------------------------------------------------

# Part 5 --- Detailed examples by subgroup

The supplier writes the product's title and description; the
subgroup supplies the fields below. For every Subgroup in the
categorization, provide a classification
specification in the following format.

## Example 1: Portland Cement

**Category path**

``` text
Building Materials
└── Cement
    └── Cements
```

**P1--P6 classification**

  -----------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- -----------------
  P1                Subgroup          Required          Cements

  P1                Cement Type       Required          Type I, Type II,
                                                        Type III, Type V,
                                                        blended type as
                                                        applicable

  P1                Product Form      Required          Powder

  P2                Material          Required          Portland cement

  P2                Composition       Recommended       Portland cement,
                                                        blended cement

  P3                Application       Required          General
                                                        construction,
                                                        concrete, masonry
                                                        where specified

  P3                Project Type      Recommended       Residential,
                                                        Commercial,
                                                        Industrial

  P4                Compressive       Recommended       Value with test
                    Strength                            age and unit

  P4                Setting Time      Recommended       Initial and final
                                                        set

  P5                Package Weight    Required          40 lb, 50 lb, 94
                                                        lb

  P5                Packaging Type    Required          Bag, bulk

  P5                Unit of Measure   Required          Bag, ton

  P6                Standard          Recommended       Applicable ASTM /
                                                        CSA standard

  P6                Certification     Verified Required Only when
                    Evidence                            certification is
                                                        claimed
  -----------------------------------------------------------------------

## Example 2: Porcelain Floor Tile

**Category path**

``` text
Floors & Area Rugs
└── Tile
    └── Ceramic & Porcelain Tile
```

  -----------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- -----------------
  P1                Subgroup          Required          Ceramic &
                                                        Porcelain Tile

  P1                Tile Shape        Required          Square,
                                                        Rectangle,
                                                        Hexagon

  P2                Material          Required          Porcelain

  P2                Finish            Required          Matte, Glossy,
                                                        Polished,
                                                        Textured

  P2                Color             Recommended       White, Gray,
                                                        Beige, Black

  P3                Application       Required          Floor, Indoor,
                                                        Outdoor where
                                                        rated

  P3                Installation      Required          Indoor, Outdoor,
                    Location                            Both

  P4                Water Absorption  Recommended       Numeric
                                                        percentage

  P4                Slip Resistance   Conditional       Applicable rating
                                      Required          

  P4                Abrasion Rating   Recommended       Applicable rating

  P5                Length            Required          12 in, 24 in, 36
                                                        in

  P5                Width             Required          12 in, 24 in, 36
                                                        in

  P5                Thickness         Required          6 mm, 8 mm, 10
                                                        mm, 12 mm

  P5                Coverage per      Required          sq ft per box
                    Package                             

  P6                Standard          Recommended       ANSI A137.1, ISO
                                                        13006 where
                                                        applicable
  -----------------------------------------------------------------------

## Example 3: THHN Electrical Wire

**Category path**

``` text
Electrical
└── Wire & Cable
    └── Power Cable & Wire
```

  --------------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- --------------------
  P1                Subgroup          Required          Power Cable &
                                                        Wire

  P1                Wire Type         Required          THHN, THWN-2 where
                                                        applicable

  P2                Conductor         Required          Copper, Aluminum
                    Material                            

  P2                Insulation        Required          PVC with nylon
                    Material                            jacket, where
                                                        specified

  P3                Application       Required          Building wiring,
                                                        conduit installation

  P3                Installation      Required          Indoor, outdoor,
                    Location                            wet/dry location
                                                        according to rating

  P4                Temperature       Required          Manufacturer-rated
                    Rating                              temperature

  P4                Voltage Rating    Required          Manufacturer-rated
                                                        voltage

  P5                Wire Gauge        Required          AWG size

  P5                Number of         Required          Single conductor,
                    Conductors                          where applicable

  P5                Color             Required          Black, white, red,
                                                        green, etc.

  P5                Sold By           Required          Foot, meter, spool,
                                                        roll

  P6                Standard          Recommended       Applicable UL, CSA,
                                                        ASTM standards

  P6                Certification     Verified Required Only when claimed
  --------------------------------------------------------------------------

## Example 4: Hex Head Bolt

**Category path**

``` text
Fastening & Joining
└── Threaded Fasteners
    └── Bolts
```

  -----------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- -----------------
  P1                Subgroup          Required          Bolts

  P1                Head Type         Required          Hex

  P2                Material          Required          Carbon Steel,
                                                        Stainless Steel

  P2                Grade             Required          Grade 2, Grade 5,
                                                        Grade 8,
                                                        applicable
                                                        stainless grade

  P2                Coating           Recommended       Plain,
                                                        Zinc-Plated,
                                                        Hot-Dip
                                                        Galvanized

  P3                Application       Recommended       General
                                                        fastening,
                                                        structural
                                                        fastening where
                                                        rated

  P4                Strength Class    Conditional       Applicable
                                      Required          grade/class

  P5                Diameter          Required          Inch or metric

  P5                Length            Required          Inch or mm

  P5                Thread Type       Required          Coarse, Fine

  P5                Thread Standard   Required          UNC, UNF, metric

  P5                Drive / Head      System Generated  Hex head
                    Details                             

  P5                Package Quantity  Required          Each, box, case

  P6                Standard          Recommended       Applicable ASTM,
                                                        SAE, ISO standard
  -----------------------------------------------------------------------

These examples are templates. Validate every technical value and
standard against the actual product and manufacturer documentation. Do
not imply that example values apply to every product in a product
family.

------------------------------------------------------------------------

# Part 6 --- Category-specific label libraries

For every Subgroup, create a complete set of applicable labels and
values. The following are examples of domain-specific label families
that should be considered where relevant.

## Building materials

-   Material
-   Grade
-   Product Form
-   Length
-   Width
-   Thickness
-   Density
-   Weight
-   Strength
-   Fire Rating
-   Moisture Resistance
-   Thermal Performance
-   Acoustic Performance
-   Application
-   Installation Method
-   Standard / Certification

## Lumber & composites

-   Wood Species
-   Wood Type
-   Treatment
-   Grade
-   Moisture Content
-   Nominal Dimensions
-   Actual Dimensions
-   Length
-   Width
-   Thickness
-   Edge Profile
-   Surface Finish
-   Indoor / Outdoor Use
-   Structural Rating
-   Certification

## Roofing

-   Roofing Material
-   Roofing Type
-   Color
-   Coverage Area
-   Panel / Shingle Length
-   Panel / Shingle Width
-   Thickness / Gauge
-   Slope Compatibility
-   Wind Rating
-   Fire Rating
-   Weather Resistance
-   Installation Method
-   Warranty
-   Standard / Certification

## Flooring & tile

-   Flooring Material
-   Product Format
-   Plank / Tile Length
-   Width
-   Thickness
-   Wear Layer
-   Finish
-   Color
-   Pattern
-   Edge Profile
-   Water Resistance
-   Slip Resistance
-   Abrasion Rating
-   Underfloor Heating Compatibility
-   Installation Method
-   Coverage per Package
-   Standard / Certification

## Paint & coatings

-   Coating Type
-   Base
-   Finish / Sheen
-   Color
-   Volume
-   Coverage
-   Drying Time
-   Recoat Time
-   Application Method
-   Interior / Exterior
-   Surface Compatibility
-   VOC Content
-   Temperature Range
-   Chemical / Weather Resistance
-   Safety Data Sheet
-   Standard / Certification

## Plumbing & pipe

-   Pipe Material
-   Pipe Type
-   Nominal Diameter
-   Actual Outside Diameter
-   Inside Diameter
-   Wall Thickness
-   Schedule
-   Length
-   Pressure Rating
-   Temperature Rating
-   Connection Type
-   End Type
-   Thread Standard
-   Fluid Compatibility
-   Potable Water Approval
-   Standard / Certification

## Electrical

-   Subgroup
-   Conductor Material
-   Wire Gauge
-   Voltage
-   Current
-   Wattage
-   Phase
-   Frequency
-   Number of Poles
-   Number of Conductors
-   Insulation Type
-   Enclosure Rating
-   IP / NEMA Rating
-   Mounting Type
-   Temperature Rating
-   Standard / Certification

## HVAC

-   Equipment Type
-   Heating / Cooling Capacity
-   BTU Rating
-   Airflow
-   Voltage
-   Phase
-   Efficiency Rating
-   Refrigerant Type
-   Filter Size
-   Duct Connection
-   Noise Rating
-   Operating Temperature
-   Indoor / Outdoor Unit
-   Standard / Certification

## Fasteners & hardware

-   Fastener Type
-   Head Type
-   Drive Type
-   Material
-   Grade
-   Coating
-   Diameter
-   Length
-   Thread Type
-   Thread Pitch
-   Thread Standard
-   Point Type
-   Load Rating
-   Package Quantity
-   Standard

## Tools & equipment

-   Tool Type
-   Power Source
-   Voltage
-   Wattage
-   Motor Type
-   Speed / RPM
-   Torque
-   Capacity
-   Cutting / Working Size
-   Battery Platform
-   Included Accessories
-   Weight
-   Warranty
-   Standard / Certification

## Safety supplies

-   PPE Type
-   Protection Type
-   Size
-   Material
-   Safety Rating
-   Impact Rating
-   Cut Rating
-   Flame Resistance
-   Electrical Rating
-   Disposable / Reusable
-   Applicable Workplace Standard
-   Certification Evidence

## Material handling & lifting

-   Equipment Type
-   Capacity
-   Load Rating
-   Lift Height
-   Reach
-   Platform Size
-   Wheel Type
-   Power Source
-   Material
-   Operating Environment
-   Safety Features
-   Standard / Certification

## Filters

-   Filter Type
-   Filter Media
-   Micron Rating
-   Filtration Efficiency
-   Flow Rate
-   Pressure Drop
-   Operating Pressure
-   Temperature Range
-   Connection Size
-   Compatible Equipment
-   Standard / Certification

## Lighting

-   Fixture Type
-   Lamp Type
-   Light Source
-   Wattage
-   Voltage
-   Lumens
-   Color Temperature
-   CRI
-   Beam Angle
-   Dimmable
-   Mounting Type
-   IP Rating
-   Indoor / Outdoor
-   Standard / Certification

These are not universal fields. Apply only those that make sense for the
selected Subgroup and add additional relevant fields when needed.

------------------------------------------------------------------------

# Part 7 --- Dynamic filter relevance

For each Subgroup, identify which P1--P6 labels should be exposed as
buyer-facing filters.

Rules:

-   Only display filters relevant to the selected category, group or
    subgroup.
-   Prefer structured values over free text.
-   Use numeric ranges for measurable attributes where appropriate.
-   Use multi-select for attributes where a product can have multiple
    valid values, such as application or certification.
-   Use single-select for mutually exclusive attributes, such as a
    specific product form, where appropriate.
-   Do not show irrelevant filters. For example:
    -   Porcelain tile: size, thickness, finish, color, slip rating,
        water absorption, coverage per box.
    -   THHN wire: gauge, conductor material, voltage rating, insulation
        type, color, sold-by unit.
    -   Concrete mix: mix type, strength, set time, yield, bag weight,
        application.
    -   Hex bolt: diameter, length, material, grade, coating, thread
        type, standard.
-   Distinguish supplier listing fields from buyer-facing filters. Some
    fields may be required for listing quality but not useful as
    filters.

For each Subgroup, mark every label as: - Supplier listing field -
Buyer filter - Both - Internal / verification only

------------------------------------------------------------------------

# Part 8 --- Controlled values and data quality

For each label, provide: - Label name - Priority (P1--P6) - Requirement
status - Field type (single-select, multi-select, numeric with unit,
text, boolean, document) - Approved values or allowed format - Whether
custom supplier values are permitted - Whether evidence or verification
is required - Whether it is a buyer-facing filter

Rules: - Use consistent names and units throughout the catalog. - Avoid
duplicate synonyms (for example, do not separately list "Stainless" and
"Stainless Steel" unless there is a meaningful distinction). - Include
metric and imperial units where relevant. - Preserve exact standards
terminology and numbers. - Never invent product performance claims,
ratings, standards, or certifications. - Use "Not specified" only when
genuinely appropriate; do not let it replace required product
information. - Make supplier-entered free text limited and controlled. -
Allow suppliers to suggest new values, but identify them as pending
approval rather than immediately adding them to the approved vocabulary.

------------------------------------------------------------------------

# Part 9 --- Final deliverables required from Claude

Produce the following, in this order:

1.  **Normalized master categorization:** Every category, group and
    subgroup from the source catalog, expanded comprehensively.
2.  **Categorization change log:** Duplicates, overlaps, renaming, merging,
    and relocation proposals, with reasons. Preserve traceability to the
    original source terms.
3.  **Complete P1--P6 label catalog:** All labels and approved values
    applicable to the subgroups.
4.  **Subgroup classification specifications:** A separate complete
    P1--P6 specification for every Subgroup, including requirement
    status and examples.
5.  **Category-specific label libraries:** Additional relevant labels
    for construction, industrial, and home improvement products.
6.  **Buyer filter mapping:** Identify which labels are listing fields,
    buyer filters, both, or internal verification fields.
7.  **Supplier examples:** Fully worked examples for a broad range of
    products, including Portland cement, concrete mix, lumber, plywood,
    roofing shingles, porcelain tile, vinyl flooring, paint, PVC pipe,
    copper fittings, THHN wire, circuit breakers, HVAC filters, hex
    bolts, anchors, power tools, safety glasses, work gloves, ladders,
    pumps, and industrial bearings.
8.  **Coverage and gap report:** List any source categories for which
    the categorization or a subgroup's label library is incomplete, and
    continue expanding them until coverage is comprehensive.

## Important instructions

-   Do not provide SQL, database schemas, API designs, backend
    architecture, or code.
-   Do not respond with only a framework or a handful of examples.
-   Do not stop after the first category list.
-   Do not treat P1--P6 as hierarchy levels. They are product
    classification priority families applied to each Subgroup.
-   Do not assume every product needs every P1--P6 field.
-   Do not use the same generic label set for every subgroup. Labels
    and values must be tailored to the actual product.
-   Do not invent certifications, standards, ratings, or technical
    specifications.
-   Use tables for label specifications and code-style tree formatting
    for the categorization.
-   If the response is too long for one message, divide it into clearly
    numbered parts and continue until the entire catalog is complete. Do
    not summarize or omit remaining categories due to length.
-   The goal is a practical master catalog that suppliers can use to
    classify products accurately and buyers can use to filter and
    compare products.
