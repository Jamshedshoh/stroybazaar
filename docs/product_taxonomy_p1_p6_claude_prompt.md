# Product Taxonomy & P1--P6 Product Classification Catalog

## Master instruction for Claude

## Objective

Create a complete, supplier-ready product taxonomy and product
classification catalog for a multi-vendor marketplace focused on
construction materials, building supplies, tools, hardware, industrial
supplies, and home improvement products.

**Do not design SQL tables, database schemas, APIs, backend
architecture, or software implementation.** The deliverable is the
actual taxonomy and the complete list of product labels, selectable
values, and examples that suppliers will use to classify products and
that buyers will use to filter products.

The output must be comprehensive, practical, consistent, and suitable
for direct use in a marketplace.

------------------------------------------------------------------------

# Part 1 --- Required taxonomy hierarchy

Use this exact hierarchy:

**Department → Category → Group → Subgroup → Product Type**

Definitions:

-   **Department:** The broadest marketplace division.
-   **Category:** A major product family within a department.
-   **Group:** A more specific family of related products.
-   **Subgroup:** A narrower classification of similar products.
-   **Product Type:** The specific sellable product classification
    selected for an individual listing.

Every product type must belong to one clear path through the hierarchy.
Do not skip levels. Where a level is not meaningful, propose a
consistent approach and explain it rather than inventing confusing or
duplicate nodes.

## Existing department and category source catalog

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

Treat these as initial category candidates under the Industrial & MRO
Supplies department. If a category should be a department or a group
instead, explain the proposed placement and preserve the original term
in a change log.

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

Treat these as initial category candidates under the Home Improvement &
Building Supplies department. Normalize overlaps with Industrial & MRO
categories while keeping the relevant product distinctions.

------------------------------------------------------------------------

# Part 2 --- Build out every level of the taxonomy

For every category above, create all appropriate:

1.  Groups
2.  Subgroups
3.  Product Types

Do not stop at a few illustrative examples. Build out a comprehensive
catalog across the entire source list.

### Taxonomy rules

-   Use clear, supplier-understandable names.
-   Product Types must be specific enough that suppliers can select the
    correct classification.
-   Avoid duplicate product types in the same taxonomy path.
-   Where the same product can be sold to different markets, avoid
    unnecessary duplication. Use the correct department/category
    placement and classification labels to distinguish application or
    industry.
-   Keep product identity separate from product attributes.
-   Do not use brands, SKUs, model numbers, dimensions, colors, or
    technical specifications as taxonomy nodes unless there is a
    compelling classification reason.
-   Avoid vague product types such as "Other" wherever a more useful
    product type can be defined.
-   Include an "Other / Not listed" option only when necessary, and
    identify it as a controlled fallback.
-   Identify categories that overlap and recommend whether they should
    be merged, cross-listed, or differentiated by intended market.
-   Do not confuse a product's intended use with what the product is.

### Required taxonomy output format

For every branch, show the complete path:

``` text
Department
└── Category
    └── Group
        └── Subgroup
            └── Product Type
```

Example:

``` text
Home Improvement & Building Supplies
└── Floors & Area Rugs
    └── Tile
        └── Ceramic & Porcelain Tile
            ├── Ceramic Floor Tile
            ├── Ceramic Wall Tile
            ├── Porcelain Floor Tile
            ├── Porcelain Wall Tile
            └── Porcelain Outdoor Paver
```

Another example:

``` text
Industrial & MRO Supplies
└── Fastening & Joining
    └── Threaded Fasteners
        └── Bolts
            ├── Hex Head Bolt
            ├── Carriage Bolt
            ├── Flange Bolt
            └── Anchor Bolt
```

These examples illustrate the required structure only. Expand the full
catalog substantially.

------------------------------------------------------------------------

# Part 3 --- Product classification labels: P1 through P6

The taxonomy determines **what the product is**. The P1--P6
classification system describes the product through labels and
attributes. Keep these two systems separate.

Each Product Type must have its own relevant P1--P6 classification
specification.

A product may have multiple labels within each priority family. Do not
assume that every product needs every label.

## P1 --- Product Identity

Purpose: Identify exactly what the product is and distinguish it from
similar products.

Possible labels and values:

-   Product Type: Portland Cement, Porcelain Tile, THHN Wire, Hex Bolt,
    PVC Pipe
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
product type exists. - Do not duplicate the Product Type already
selected in the taxonomy unless it is useful as a listing field.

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

P2 rules: - Only show material choices relevant to the Product Type. -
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
Product Type.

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

For each label/attribute under every Product Type, assign one
requirement status:

-   **Required:** Supplier must provide it to publish the product.
-   **Conditional Required:** Required only when a condition applies
    (for example, voltage for electrical products).
-   **Recommended:** Strongly encouraged because it improves search and
    comparison.
-   **Optional:** Useful additional information.
-   **System Generated:** Generated from taxonomy, units, or platform
    rules rather than entered manually.
-   **Verified Required:** Supplier must provide evidence or
    documentation.

Also assign a priority family P1--P6.

Example:

  -----------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- -----------------
  P1                Product Type      Required          Porcelain Floor
                                                        Tile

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
the specific product type.

------------------------------------------------------------------------

# Part 5 --- Detailed examples by product type

For every Product Type in the taxonomy, provide a classification
specification in the following format.

## Example 1: Portland Cement

**Taxonomy path**

``` text
Home Improvement & Building Supplies
└── Building Materials
    └── Cement, Concrete & Masonry
        └── Cement
            └── Portland Cement
```

**P1--P6 classification**

  -----------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- -----------------
  P1                Product Type      Required          Portland Cement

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

**Taxonomy path**

``` text
Home Improvement & Building Supplies
└── Floors & Area Rugs
    └── Tile
        └── Ceramic & Porcelain Tile
            └── Porcelain Floor Tile
```

  -----------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- -----------------
  P1                Product Type      Required          Porcelain Floor
                                                        Tile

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

**Taxonomy path**

``` text
Industrial & MRO Supplies
└── Electrical Power & Control
    └── Wire & Cable
        └── Building Wire
            └── THHN Wire
```

  --------------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- --------------------
  P1                Product Type      Required          THHN Wire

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

**Taxonomy path**

``` text
Industrial & MRO Supplies
└── Fastening & Joining
    └── Threaded Fasteners
        └── Bolts
            └── Hex Head Bolt
```

  -----------------------------------------------------------------------
  Priority          Label             Requirement       Example values
  ----------------- ----------------- ----------------- -----------------
  P1                Product Type      Required          Hex Head Bolt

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

For every Product Type, create a complete set of applicable labels and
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

-   Product Type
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
selected Product Type and add additional relevant fields when needed.

------------------------------------------------------------------------

# Part 7 --- Dynamic filter relevance

For each Product Type, identify which P1--P6 labels should be exposed as
buyer-facing filters.

Rules:

-   Only display filters relevant to the selected category, group,
    subgroup, or product type.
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

For each Product Type, mark every label as: - Supplier listing field -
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

1.  **Normalized master taxonomy:** Every department, category, group,
    subgroup, and product type from the source catalog, expanded
    comprehensively.
2.  **Taxonomy change log:** Duplicates, overlaps, renaming, merging,
    and relocation proposals, with reasons. Preserve traceability to the
    original source terms.
3.  **Complete P1--P6 label catalog:** All labels and approved values
    applicable to the product types.
4.  **Product-type classification specifications:** A separate complete
    P1--P6 specification for every Product Type, including requirement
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
    the taxonomy or product-type label library is incomplete, and
    continue expanding them until coverage is comprehensive.

## Important instructions

-   Do not provide SQL, database schemas, API designs, backend
    architecture, or code.
-   Do not respond with only a framework or a handful of examples.
-   Do not stop after the first department.
-   Do not treat P1--P6 as hierarchy levels. They are product
    classification priority families applied to each Product Type.
-   Do not assume every product needs every P1--P6 field.
-   Do not use the same generic label set for every product type. Labels
    and values must be tailored to the actual product.
-   Do not invent certifications, standards, ratings, or technical
    specifications.
-   Use tables for label specifications and code-style tree formatting
    for the taxonomy.
-   If the response is too long for one message, divide it into clearly
    numbered parts and continue until the entire catalog is complete. Do
    not summarize or omit remaining categories due to length.
-   The goal is a practical master catalog that suppliers can use to
    classify products accurately and buyers can use to filter and
    compare products.
