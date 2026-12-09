
/**
 * =========================================================
 * HKD ERP - BULK SALES STYLE + MULTIPLE BOM SEED SCRIPT
 * =========================================================
 *
 * Existing collections only:
 * 1. users
 * 2. r&d-Styles
 * 3. DevelopmentBOM
 * 4. PurchaseOrders
 * 5. sales-Styles
 *
 * Each Style:
 * - 2 to 5 BOMs
 * - 13 material rows per BOM
 * - Multiple seasons, customers, products and colors
 * - BOM quantities total exactly equals totalOrderQty
 *
 * Usage:
 *
 * DRY RUN:
 * node scripts/seed-sales-styles.js
 *
 * INSERT 100:
 * node scripts/seed-sales-styles.js --commit
 *
 * INSERT 500:
 * node scripts/seed-sales-styles.js --commit --count=500
 *
 * INSERT 1000:
 * node scripts/seed-sales-styles.js --commit --count=1000
 *
 * =========================================================
 */

require('dotenv').config();

const mongoose = require('mongoose');

const { connectDB } = require('../config/db');

const {
  SalesStyle,
  User,
} = require('../models/model');

// =========================================================
// CONFIGURATION
// =========================================================

const args = process.argv.slice(2);

const COMMIT = args.includes('--commit');

const countArg = args.find((arg) =>
  arg.startsWith('--count=')
);

const TOTAL_STYLES = countArg
  ? Math.max(
      1,
      Math.min(
        10000,
        Number(countArg.split('=')[1]) || 100
      )
    )
  : 100;

const BATCH_SIZE = 250;

const ADMIN_USERNAME =
  process.env.SEED_USERNAME || 'admin';

const MIN_BOMS_PER_STYLE = 2;
const MAX_BOMS_PER_STYLE = 5;

// =========================================================
// MASTER DATA
// =========================================================

const customers = [
  {
    customer: 'DECATHLON (WOVEN)',
    brandName: 'Decathlon',
    fobRange: [12, 28],
  },
  {
    customer: 'DECATHLON (KNIT)',
    brandName: 'Decathlon',
    fobRange: [5, 18],
  },
  {
    customer: 'H&M',
    brandName: 'H&M',
    fobRange: [8, 25],
  },
  {
    customer: 'C&A',
    brandName: 'C&A',
    fobRange: [7, 22],
  },
  {
    customer: 'LIDL',
    brandName: 'Lidl',
    fobRange: [6, 20],
  },
];

const products = [
  {
    type: 'Jacket',
    description:
      "Men's Lightweight Water Resistant Hooded Jacket",
    model: 'JKT',
  },
  {
    type: 'Trouser',
    description: 'Men Outdoor Stretch Woven Trousers',
    model: 'TRS',
  },
  {
    type: 'Shorts',
    description: 'Men Quick Dry Outdoor Shorts',
    model: 'SRT',
  },
  {
    type: 'Shirt',
    description: 'Men Casual Woven Long Sleeve Shirt',
    model: 'SHT',
  },
  {
    type: 'Windbreaker',
    description: 'Lightweight Wind Resistant Sports Jacket',
    model: 'WBK',
  },
  {
    type: 'Raincoat',
    description: 'Waterproof Outdoor Rain Jacket',
    model: 'RNC',
  },
  {
    type: 'T-Shirt',
    description: 'Men Performance Quick Dry T-Shirt',
    model: 'TSH',
  },
  {
    type: 'Polo Shirt',
    description: 'Men Casual Performance Polo Shirt',
    model: 'POL',
  },
];

const colors = [
  'Navy Blue',
  'Black',
  'Olive Green',
  'Charcoal Grey',
  'Royal Blue',
  'Dark Grey',
  'Khaki',
  'Red',
  'Forest Green',
  'Stone Grey',
];

const seasons = [
  { type: 'SS', year: '2026' },
  { type: 'FW', year: '2026' },
  { type: 'SS', year: '2027' },
  { type: 'FW', year: '2027' },
];

const sizes = [
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
];

const suppliers = [
  {
    name: 'ABC Textile Mills',
    country: 'China',
    source: 'Import',
  },
  {
    name: 'XYZ Textile Ltd.',
    country: 'Bangladesh',
    source: 'Local',
  },
  {
    name: 'YKK Bangladesh',
    country: 'Bangladesh',
    source: 'Local',
  },
  {
    name: 'Coats Bangladesh',
    country: 'Bangladesh',
    source: 'Local',
  },
  {
    name: 'Label House',
    country: 'Bangladesh',
    source: 'Local',
  },
  {
    name: 'Packwell Ltd.',
    country: 'Bangladesh',
    source: 'Local',
  },
];

// =========================================================
// MATERIAL TEMPLATES
// =========================================================

const materialTemplates = [
  {
    category: 'Fabric',
    materialName: 'Shell Fabric',
    materialModelCode: 'FAB-POLY-001',
    materialDescription:
      '100% Polyester Plain Weave Fabric',
    unit: 'YDS',
    consumption: 1.65,
    wastage: 3,
    width: '58',
    supplierIndex: 0,
  },
  {
    category: 'Fabric',
    materialName: 'Lining Fabric',
    materialModelCode: 'FAB-LIN-002',
    materialDescription:
      '100% Polyester Mesh Lining',
    unit: 'YDS',
    consumption: 0.85,
    wastage: 3,
    width: '58',
    supplierIndex: 1,
  },
  {
    category: 'Accessories',
    materialName: 'Main Zipper',
    materialModelCode: 'ZIP-001',
    materialDescription: 'Nylon Coil Zipper No. 5',
    unit: 'PCS',
    consumption: 1,
    wastage: 2,
    supplierIndex: 2,
  },
  {
    category: 'Accessories',
    materialName: 'Drawcord',
    materialModelCode: 'TRM-001',
    materialDescription:
      'Polyester Round Drawcord 3mm',
    unit: 'PCS',
    consumption: 1,
    wastage: 3,
    supplierIndex: 1,
  },
  {
    category: 'Accessories',
    materialName: 'Elastic Tape',
    materialModelCode: 'ELT-001',
    materialDescription: 'Elastic Tape 20mm',
    unit: 'MTR',
    consumption: 0.35,
    wastage: 3,
    width: '20',
    supplierIndex: 1,
  },
  {
    category: 'Accessories',
    materialName: 'Sewing Thread',
    materialModelCode: 'THR-001',
    materialDescription:
      'Polyester Spun Sewing Thread',
    unit: 'CONE',
    consumption: 0.025,
    wastage: 5,
    supplierIndex: 3,
  },
  {
    category: 'Accessories',
    materialName: 'Main Label',
    materialModelCode: 'LBL-001',
    materialDescription:
      'Woven Brand Main Label',
    unit: 'PCS',
    consumption: 1,
    wastage: 2,
    supplierIndex: 4,
  },
  {
    category: 'Accessories',
    materialName: 'Care Label',
    materialModelCode: 'LBL-002',
    materialDescription:
      'Printed Washing Instruction Label',
    unit: 'PCS',
    consumption: 1,
    wastage: 2,
    supplierIndex: 4,
  },
  {
    category: 'Accessories',
    materialName: 'Size Label',
    materialModelCode: 'LBL-003',
    materialDescription:
      'Woven Garments Size Label',
    unit: 'PCS',
    consumption: 1,
    wastage: 2,
    supplierIndex: 4,
  },
  {
    category: 'Print & Embroidery',
    materialName: 'Logo Print',
    materialModelCode: 'PRT-001',
    materialDescription:
      'Heat Transfer Brand Logo',
    unit: 'PCS',
    consumption: 1,
    wastage: 2,
    supplierIndex: 4,
  },
  {
    category: 'Packing',
    materialName: 'Hang Tag',
    materialModelCode: 'TAG-001',
    materialDescription:
      'Printed Barcode Hang Tag',
    unit: 'PCS',
    consumption: 1,
    wastage: 2,
    supplierIndex: 4,
  },
  {
    category: 'Packing',
    materialName: 'Poly Bag',
    materialModelCode: 'PKG-001',
    materialDescription:
      'Transparent LDPE Packing Bag',
    unit: 'PCS',
    consumption: 1,
    wastage: 2,
    supplierIndex: 5,
  },
  {
    category: 'Packing',
    materialName: 'Export Carton',
    materialModelCode: 'PKG-002',
    materialDescription: '5 Ply Export Carton',
    unit: 'PCS',
    consumption: 0.05,
    wastage: 2,
    supplierIndex: 5,
  },
];

// =========================================================
// HELPERS
// =========================================================

function pick(array, index) {
  return array[index % array.length];
}

function randomBetween(min, max) {
  return Math.floor(
    Math.random() * (max - min + 1)
  ) + min;
}

function randomFOB(min, max) {
  return Number(
    (
      Math.random() * (max - min) + min
    ).toFixed(2)
  );
}

function makeStyleNo(index) {
  return `HKD-${String(index + 1).padStart(6, '0')}`;
}

function makeSizeBreakdown(totalQty) {
  const selectedSizes = [
    'XS',
    'S',
    'M',
    'L',
    'XL',
    'XXL',
  ];

  const weights = [5, 15, 30, 25, 15, 10];

  const totalWeight = weights.reduce(
    (sum, value) => sum + value,
    0
  );

  let remaining = totalQty;

  return selectedSizes.map((size, index) => {
    const qty =
      index === selectedSizes.length - 1
        ? remaining
        : Math.floor(
            (totalQty * weights[index]) /
              totalWeight
          );

    remaining -= qty;

    return {
      size,
      qty,
    };
  });
}

// =========================================================
// GENERATE BOM MATERIAL ROWS
// =========================================================

function makeBOMRows(
  styleIndex,
  bomIndex,
  colorName
) {
  return materialTemplates.map(
    (material, materialIndex) => {
      const supplier = suppliers[
        material.supplierIndex
      ];

      return {
        rowId:
          `ROW-${styleIndex}-${bomIndex}-${String(
            materialIndex + 1
          ).padStart(3, '0')}`,

        category: material.category,

        materialName: material.materialName,

        materialModelCode:
          material.materialModelCode,

        materialDescription:
          material.materialDescription,

        articleCode:
          `ART-${material.materialModelCode}`,

        materialColorName:
          material.category === 'Fabric'
            ? colorName
            : material.category === 'Packing'
              ? 'Transparent'
              : 'Black',

        cuttableWidth: material.width || '',

        size: 'All Sizes',

        unit: material.unit,

        supplier: supplier.name,

        countryOrigin: supplier.country,

        unitPrice: Number(
          (
            Math.random() * 2 + 0.1
          ).toFixed(3)
        ),

        consumption: material.consumption,

        wastage: material.wastage,
      };
    }
  );
}

// =========================================================
// GENERATE MULTIPLE BOM QUANTITIES
// Total of all BOM quantities = totalOrderQty
// =========================================================

function generateBOMQuantities(
  totalOrderQty,
  bomCount
) {
  const quantities = [];

  let remaining = totalOrderQty;

  // Random weights ensure the BOM quantities
  // are distributed while their total stays exact.
  const weights = Array.from(
    { length: bomCount },
    () => randomBetween(70, 130)
  );

  const totalWeight = weights.reduce(
    (sum, value) => sum + value,
    0
  );

  for (let i = 0; i < bomCount; i++) {
    const qty =
      i === bomCount - 1
        ? remaining
        : Math.floor(
            (totalOrderQty * weights[i]) /
              totalWeight
          );

    quantities.push(qty);
    remaining -= qty;
  }

  // Ensure no zero-quantity BOM.
  for (let i = 0; i < quantities.length; i++) {
    if (quantities[i] < 1) {
      const donorIndex = quantities.findIndex(
        (value, index) =>
          index !== i && value > 1
      );

      if (donorIndex !== -1) {
        quantities[donorIndex] -= 1;
        quantities[i] += 1;
      }
    }
  }

  return quantities;
}

// =========================================================
// GENERATE MULTIPLE BOMs FOR ONE STYLE
// =========================================================

function generateMultipleBOMs(
  styleNo,
  totalOrderQty,
  styleIndex,
  user,
  colorName
) {
  const bomCount = randomBetween(
    MIN_BOMS_PER_STYLE,
    MAX_BOMS_PER_STYLE
  );

  const quantities = generateBOMQuantities(
    totalOrderQty,
    bomCount
  );

  return quantities.map((qty, index) => {
    const bomSequence = String(
      index + 1
    ).padStart(2, '0');

    return {
      bomNo: `BOM-${styleNo}-${bomSequence}`,

      qty,

      status: pick(
        ['Sales', 'CAD', 'Sales Review'],
        styleIndex + index
      ),

      rows: makeBOMRows(
        styleIndex,
        index + 1,
        colorName
      ),

      registeredBy: {
        userId: user._id,
        username: user.username,
      },

      sentToCadAt: null,

      cadCompletedAt: null,

      cadBy: null,
    };
  });
}

// =========================================================
// GENERATE COMPLETE STYLE
// =========================================================

function generateStyle(index, user) {
  const customer = pick(
    customers,
    index
  );

  const product = pick(
    products,
    index + 2
  );

  const seasonData = pick(
    seasons,
    index
  );

  const colorName = pick(
    colors,
    index + 3
  );

  const season =
    `${seasonData.type} ${seasonData.year}`;

  const totalOrderQty = randomBetween(
    1000,
    15000
  );

  const fob = randomFOB(
    customer.fobRange[0],
    customer.fobRange[1]
  );

  const styleNo = makeStyleNo(index);

  const modelCode =
    `${seasonData.type}${seasonData.year.slice(-2)}-${product.model}-${String(index + 1).padStart(4, '0')}`;

  const byDate = new Date(
    Date.now() +
      randomBetween(30, 180) * 86400000
  );

  const sizes = makeSizeBreakdown(
    totalOrderQty
  );

  const boms = generateMultipleBOMs(
    styleNo,
    totalOrderQty,
    index + 1,
    user,
    colorName
  );

  return {
    customer: customer.customer,

    brandName: customer.brandName,

    season,

    seasonType: seasonData.type,

    year: seasonData.year,

    registeredBy: {
      userId: user._id,
      username: user.username,
    },

    styleNo,

    description: product.description,

    modelCode,

    colorName,

    productType: product.type,

    totalOrderQty,

    fob,

    byDate,

    selectionQty: randomBetween(
      0,
      totalOrderQty
    ),

    componentStockQty: 0,

    fgStockQty: 0,

    supplyMethod: pick(
      [
        'MTS',
        'MTO',
        'CPT MAX',
        'FULL LEADTIME',
      ],
      index
    ),

    supplyMethodOther: '',

    sizes,

    image: null,

    boms,
  };
}

// =========================================================
// VALIDATE GENERATED DATA BEFORE INSERT
// =========================================================

function validateStyle(style) {
  const sizeTotal = style.sizes.reduce(
    (sum, item) => sum + item.qty,
    0
  );

  const bomTotal = style.boms.reduce(
    (sum, bom) => sum + bom.qty,
    0
  );

  if (sizeTotal !== style.totalOrderQty) {
    throw new Error(
      `Size quantity mismatch: ${style.styleNo}`
    );
  }

  if (bomTotal !== style.totalOrderQty) {
    throw new Error(
      `BOM quantity mismatch: ${style.styleNo}`
    );
  }

  if (
    style.boms.length < MIN_BOMS_PER_STYLE ||
    style.boms.length > MAX_BOMS_PER_STYLE
  ) {
    throw new Error(
      `Invalid BOM count: ${style.styleNo}`
    );
  }

  for (const bom of style.boms) {
    if (!bom.rows.length) {
      throw new Error(
        `BOM has no material rows: ${bom.bomNo}`
      );
    }

    if (bom.rows.length !== materialTemplates.length) {
      throw new Error(
        `Unexpected material count: ${bom.bomNo}`
      );
    }
  }
}

// =========================================================
// MAIN SEED FUNCTION
// =========================================================

async function seedSalesStyles() {
  try {
    await connectDB();

    console.log('\n====================================');
    console.log(' HKD ERP SALES STYLE BULK SEED');
    console.log('====================================');

    console.log(
      `Requested styles: ${TOTAL_STYLES}`
    );

    console.log(
      `BOM per style: ${MIN_BOMS_PER_STYLE}-${MAX_BOMS_PER_STYLE}`
    );

    console.log(
      `Mode: ${COMMIT ? 'COMMIT' : 'DRY RUN'}`
    );

    // Find existing admin.
    const user = await User.findOne({
      username: ADMIN_USERNAME,
    }).select('_id username');

    if (!user) {
      throw new Error(
        `Admin user "${ADMIN_USERNAME}" not found.`
      );
    }

    console.log(
      `Registered By: ${user.username}`
    );

    // Generate all styles.
    const documents = Array.from(
      { length: TOTAL_STYLES },
      (_, index) => generateStyle(index, user)
    );

    // Validate before touching the database.
    documents.forEach(validateStyle);

    const totalBOMs = documents.reduce(
      (sum, style) => sum + style.boms.length,
      0
    );

    const totalMaterials = documents.reduce(
      (sum, style) =>
        sum +
        style.boms.reduce(
          (bomSum, bom) =>
            bomSum + bom.rows.length,
          0
        ),
      0
    );

    console.log('\nGENERATED SUMMARY');
    console.log('-----------------------------');

    console.log(
      `Styles: ${documents.length}`
    );

    console.log(
      `BOMs: ${totalBOMs}`
    );

    console.log(
      `Material Rows: ${totalMaterials}`
    );

    if (!COMMIT) {
      console.log('\nDRY RUN SUCCESSFUL');
      console.log(
        'No database records have been changed.'
      );

      console.log('\nSAMPLE STYLE:');

      console.dir(
        documents[0],
        {
          depth: null,
          colors: true,
        }
      );

      console.log('\nTo insert records:');

      console.log(
        `node scripts/seed-sales-styles.js --commit --count=${TOTAL_STYLES}`
      );

      return;
    }

    // Create bulk upsert operations.
    // Existing records will never be overwritten.
    const operations = documents.map(
      (document) => ({
        updateOne: {
          filter: {
            styleNo: document.styleNo,
            modelCode: document.modelCode,
            season: document.season,
          },

          update: {
            $setOnInsert: document,
          },

          upsert: true,
        },
      })
    );

    let inserted = 0;
    let existing = 0;

    // Process in batches.
    for (
      let i = 0;
      i < operations.length;
      i += BATCH_SIZE
    ) {
      const batch = operations.slice(
        i,
        i + BATCH_SIZE
      );

      const result = await SalesStyle.bulkWrite(
        batch,
        {
          ordered: false,
        }
      );

      inserted += result.upsertedCount || 0;

      existing += result.matchedCount || 0;

      console.log(
        `Processed ${Math.min(
          i + BATCH_SIZE,
          TOTAL_STYLES
        )}/${TOTAL_STYLES}`
      );
    }

    const totalStylesInDB =
      await SalesStyle.countDocuments();

    console.log('\n====================================');
    console.log(' BULK SEED COMPLETED');
    console.log('====================================');

    console.log(
      `Requested: ${TOTAL_STYLES}`
    );

    console.log(
      `Inserted: ${inserted}`
    );

    console.log(
      `Already existed: ${existing}`
    );

    console.log(
      `Total Styles in DB: ${totalStylesInDB}`
    );

  } catch (error) {
    console.error('\nSEED ERROR:');

    console.error(error);

    process.exitCode = 1;

  } finally {
    await mongoose.disconnect();
  }
}

// =========================================================
// START
// =========================================================

seedSalesStyles();
