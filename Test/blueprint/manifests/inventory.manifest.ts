/**
 * inventory.manifest.ts - TEMPLATE manifest for an inventory management system.
 *
 * This is a starting point, not the final truth. It encodes the domain shape
 * the system is known to have: overview, products, categories, media,
 * movements, inventory. Every value marked `todo:` is a decision the agent
 * must confirm with a human before writing tests against it.
 *
 * Steps:
 *   1. Copy this file into the project as `testkit.manifest.ts`.
 *   2. Read the project source and reconcile every `todo:` and every
 *      `openQuestions` entry.
 *   3. Run: manifest-lint testkit.manifest.ts
 *   4. Fix what the linter reports, then generate the test layers.
 *
 * The manifest is the only place the domain is described. If a test
 * contradicts the manifest, the manifest is right.
 */

import type { Manifest } from '../manifest.schema.ts';

export const manifest: Manifest = {
  project: {
    name: 'inventory',
    stack: {
      language: 'typescript',
      framework: 'todo: react | vue | nuxt | next | ...',
      orm: 'todo: prisma | drizzle | typeorm | knex | raw sql',
      database: 'todo: postgres | mysql | sqlite',
      apiStyle: 'rest',
      openApiPath: 'todo: path to the generated openapi.json, if one exists',
      unitDir: 'tests/unit',
      integrationDir: 'tests/integration',
      e2eDir: 'tests/e2e',
      dbDir: 'tests/db',
    },
    baseUrl: {
      dev: 'http://localhost:3000',
      test: 'http://localhost:3001',
    },
  },

  // ───────────────────────────────────────────────────────────────────────────
  // Roles - the permission matrix. Every auth invariant derives from here.
  // ───────────────────────────────────────────────────────────────────────────
  roles: [
    {
      id: 'admin',
      label: 'Administrator',
      permissions: ['*'],
      seesSensitive: true,
    },
    {
      id: 'manager',
      label: 'Inventory Manager',
      permissions: [
        'product.read',
        'product.write',
        'category.read',
        'category.write',
        'media.read',
        'media.write',
        'movement.read',
        'movement.create',
        'movement.post',
        'stock.read',
      ],
      seesSensitive: true,
    },
    {
      id: 'operator',
      label: 'Warehouse Operator',
      permissions: [
        'product.read',
        'media.read',
        'media.write',
        'movement.read',
        'movement.create',
        'movement.post',
        'stock.read',
      ],
      seesSensitive: false,
    },
    {
      id: 'viewer',
      label: 'Read-only Auditor',
      permissions: [
        'product.read',
        'category.read',
        'media.read',
        'movement.read',
        'stock.read',
      ],
      seesSensitive: false,
    },
  ],

  // ───────────────────────────────────────────────────────────────────────────
  // Entities - the data model. Fields drive the auto edge-case matrix.
  // ───────────────────────────────────────────────────────────────────────────
  entities: [
    {
      id: 'category',
      label: 'Categories',
      table: 'categories',
      pk: 'id',
      factory: 'makeCategory',
      fields: [
        { name: 'id', type: 'uuid', required: true, immutable: true },
        {
          name: 'name',
          type: 'string',
          required: true,
          maxLength: 120,
          description: 'Unique among siblings, not globally',
        },
        {
          name: 'slug',
          type: 'string',
          required: true,
          unique: true,
          immutable: true,
          maxLength: 140,
        },
        {
          name: 'parentId',
          type: 'uuid',
          references: { entity: 'category', onDelete: 'restrict' },
          description: 'Self-reference forms a tree. Cycles are forbidden.',
        },
        { name: 'description', type: 'text' },
        { name: 'position', type: 'integer', default: 0, min: 0 },
        { name: 'isArchived', type: 'boolean', default: false },
      ],
      invariants: [
        {
          id: 'INV-CAT-001',
          statement: 'The category tree contains no cycles.',
          kind: 'relation',
          layer: 'db',
          enforcedAt: 'app',
          severity: 'critical',
          entity: 'category',
          how: 'Walk parentId upward with a visited set; creating or moving a category that would close a loop must fail.',
        },
        {
          id: 'INV-CAT-002',
          statement: 'Two sibling categories cannot share a name.',
          kind: 'entity',
          layer: 'integration',
          enforcedAt: 'db',
          severity: 'high',
          entity: 'category',
          how: 'Unique index on (parentId, name).',
        },
        {
          id: 'INV-CAT-003',
          statement: 'Archiving a category cascades to its descendants.',
          kind: 'relation',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'medium',
          entity: 'category',
          how: 'Archive a parent, assert every descendant is also archived.',
          todo: 'confirm: cascade archive, or block archiving a parent that still has active children?',
        },
      ],
    },

    {
      id: 'product',
      label: 'Products',
      table: 'products',
      pk: 'id',
      factory: 'makeProduct',
      fields: [
        { name: 'id', type: 'uuid', required: true, immutable: true },
        {
          name: 'sku',
          type: 'string',
          required: true,
          unique: true,
          immutable: true,
          maxLength: 64,
          description: 'Stock-keeping unit. Never reused, never editable.',
        },
        { name: 'name', type: 'string', required: true, maxLength: 255 },
        { name: 'description', type: 'text' },
        {
          name: 'price',
          type: 'decimal',
          required: true,
          min: 0,
          precision: 12,
          scale: 2,
          description: 'Unit price. Decimal, never float.',
        },
        {
          name: 'cost',
          type: 'decimal',
          min: 0,
          precision: 12,
          scale: 2,
          sensitive: true,
          description: 'Unit cost. Hidden from the viewer role.',
        },
        {
          name: 'categoryId',
          type: 'uuid',
          references: { entity: 'category', onDelete: 'restrict' },
        },
        {
          name: 'mediaId',
          type: 'uuid',
          references: { entity: 'media', onDelete: 'set null' },
        },
        {
          name: 'status',
          type: 'enum',
          required: true,
          default: 'active',
          enum: ['active', 'discontinued'],
        },
        { name: 'reorderPoint', type: 'decimal', min: 0, scale: 3 },
      ],
      invariants: [
        {
          id: 'INV-PROD-001',
          statement: 'A SKU is unique across all products.',
          kind: 'entity',
          layer: 'db',
          enforcedAt: 'db',
          severity: 'critical',
          entity: 'product',
          how: 'Unique index on sku. Assert the DB rejects the duplicate, not just the API.',
        },
        {
          id: 'INV-PROD-002',
          statement: 'A SKU cannot change after the product is created.',
          kind: 'entity',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'critical',
          entity: 'product',
          how: 'PATCH sku on an existing product must be rejected.',
        },
        {
          id: 'INV-PROD-003',
          statement: 'Price is never negative and never loses precision.',
          kind: 'money',
          layer: 'unit',
          enforcedAt: 'app',
          severity: 'critical',
          entity: 'product',
          how: 'Property test: 0.1 + 0.2 semantics hold; scale never exceeds 2; no float drift.',
        },
        {
          id: 'INV-PROD-004',
          statement: 'Assigning a product to a category does not create a category cycle.',
          kind: 'relation',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'high',
          entity: 'product',
          how: 'Attach a product to a category that is its own ancestor.',
        },
        {
          id: 'INV-PROD-005',
          statement: 'A discontinued product keeps its history but cannot be added to a movement.',
          kind: 'lifecycle',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'high',
          entity: 'product',
          how: 'Discontinue a product, attempt to create a movement for it, expect rejection.',
        },
        {
          id: 'INV-PROD-006',
          statement: 'Cost is never returned to roles without the sensitive permission.',
          kind: 'auth',
          layer: 'integration',
          enforcedAt: 'api',
          severity: 'critical',
          entity: 'product',
          how: 'GET products as viewer; assert the cost field is absent, not zero.',
        },
      ],
    },

    {
      id: 'media',
      label: 'Media',
      table: 'media',
      pk: 'id',
      factory: 'makeMedia',
      fields: [
        { name: 'id', type: 'uuid', required: true, immutable: true },
        {
          name: 'filename',
          type: 'string',
          required: true,
          maxLength: 255,
        },
        {
          name: 'mimeType',
          type: 'string',
          required: true,
          description: 'Must be in the allowlist and must match the actual file content.',
        },
        {
          name: 'sizeBytes',
          type: 'integer',
          required: true,
          min: 1,
        },
        {
          name: 'storageKey',
          type: 'string',
          required: true,
          unique: true,
          description: 'Object-store key. Never exposed directly to the client.',
        },
        {
          name: 'altText',
          type: 'string',
          maxLength: 255,
          description: 'Required for images - a11y invariant.',
        },
        { name: 'uploadedBy', type: 'uuid', references: { entity: 'user', onDelete: 'restrict' } },
        { name: 'uploadedAt', type: 'datetime', required: true, immutable: true },
      ],
      invariants: [
        {
          id: 'INV-MEDIA-001',
          statement: 'An upload is rejected unless its mime type is allowlisted and its content matches.',
          kind: 'field',
          layer: 'integration',
          enforcedAt: 'api',
          severity: 'critical',
          entity: 'media',
          how: 'Upload a .php renamed to .jpg, and an SVG with script content. Both must be rejected.',
        },
        {
          id: 'INV-MEDIA-002',
          statement: 'Media referenced by a product cannot be hard-deleted; it is detached.',
          kind: 'relation',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'high',
          entity: 'media',
          how: 'Delete media that a product points at. Assert the product survives with a null mediaId.',
        },
        {
          id: 'INV-MEDIA-003',
          statement: 'An image without alt text cannot be attached to a product.',
          kind: 'field',
          layer: 'e2e',
          enforcedAt: 'ui',
          severity: 'medium',
          entity: 'media',
          how: 'Upload an image, try to attach without alt text, expect a blocking validation message.',
        },
        {
          id: 'INV-MEDIA-004',
          statement: 'The storage key is never present in any API response.',
          kind: 'auth',
          layer: 'integration',
          enforcedAt: 'api',
          severity: 'high',
          entity: 'media',
          how: 'GET media as every role; assert storageKey is absent.',
        },
      ],
    },

    {
      id: 'user',
      label: 'Users',
      table: 'users',
      pk: 'id',
      factory: 'makeUser',
      fields: [
        { name: 'id', type: 'uuid', required: true, immutable: true },
        { name: 'email', type: 'email', required: true, unique: true },
        { name: 'name', type: 'string', required: true, maxLength: 120 },
        {
          name: 'roleId',
          type: 'string',
          required: true,
          description: 'Matches a role id from the roles table.',
        },
        { name: 'isActive', type: 'boolean', default: true },
      ],
      invariants: [
        {
          id: 'INV-USER-001',
          statement: 'A deactivated user cannot authenticate.',
          kind: 'auth',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'high',
          entity: 'user',
          how: 'Deactivate a user, try to sign in, expect rejection.',
        },
        {
          id: 'INV-USER-002',
          statement: 'A user always has exactly one role, and that role grants exactly the permissions listed in the manifest.',
          kind: 'relation',
          layer: 'db',
          enforcedAt: 'db',
          severity: 'critical',
          entity: 'user',
          how: 'Assert the roleId column is NOT NULL and FK-constrained to the roles table.',
        },
      ],
    },

    {
      id: 'location',
      label: 'Locations',
      table: 'locations',
      pk: 'id',
      factory: 'makeLocation',
      fields: [
        { name: 'id', type: 'uuid', required: true, immutable: true },
        { name: 'code', type: 'string', required: true, unique: true, maxLength: 16 },
        { name: 'name', type: 'string', required: true, maxLength: 120 },
        {
          name: 'kind',
          type: 'enum',
          required: true,
          enum: ['warehouse', 'store', 'bin'],
        },
        { name: 'isActive', type: 'boolean', default: true },
      ],
      invariants: [
        {
          id: 'INV-LOC-001',
          statement: 'A location code is unique.',
          kind: 'entity',
          layer: 'db',
          enforcedAt: 'db',
          severity: 'high',
          entity: 'location',
          how: 'Unique index on code.',
        },
        {
          id: 'INV-LOC-002',
          statement: 'A location that still holds stock cannot be deactivated.',
          kind: 'relation',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'high',
          entity: 'location',
          how: 'Deactivate a location with a non-zero balance. Expect rejection.',
          todo: 'confirm: blocked, or allowed with a warning?',
        },
      ],
    },

    {
      id: 'movement',
      label: 'Movements',
      table: 'movements',
      pk: 'id',
      factory: 'makeMovement',
      fields: [
        { name: 'id', type: 'uuid', required: true, immutable: true },
        {
          name: 'productId',
          type: 'uuid',
          required: true,
          references: { entity: 'product', onDelete: 'restrict' },
        },
        {
          name: 'fromLocationId',
          type: 'uuid',
          references: { entity: 'location', onDelete: 'restrict' },
          description: 'Null for an inbound movement.',
        },
        {
          name: 'toLocationId',
          type: 'uuid',
          references: { entity: 'location', onDelete: 'restrict' },
          description: 'Null for an outbound movement.',
        },
        {
          name: 'quantity',
          type: 'decimal',
          required: true,
          scale: 3,
          description: 'Always positive. A decrease is a different movement type, not a negative.',
        },
        {
          name: 'kind',
          type: 'enum',
          required: true,
          enum: ['receipt', 'issue', 'transfer', 'adjustment'],
        },
        {
          name: 'status',
          type: 'enum',
          required: true,
          default: 'draft',
          enum: ['draft', 'posted', 'reversed'],
        },
        { name: 'reason', type: 'string', maxLength: 255 },
        { name: 'reversesId', type: 'uuid', references: { entity: 'movement', onDelete: 'restrict' } },
        { name: 'createdBy', type: 'uuid', references: { entity: 'user', onDelete: 'restrict' } },
        { name: 'createdAt', type: 'datetime', required: true, immutable: true },
        { name: 'postedAt', type: 'datetime' },
      ],
      invariants: [
        {
          id: 'INV-MOVE-001',
          statement: 'A movement quantity is always greater than zero.',
          kind: 'field',
          layer: 'db',
          enforcedAt: 'db',
          severity: 'critical',
          entity: 'movement',
          how: 'CHECK (quantity > 0) at the database level.',
        },
        {
          id: 'INV-MOVE-002',
          statement: 'A transfer must have different source and destination locations.',
          kind: 'entity',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'high',
          entity: 'movement',
          how: 'Create a transfer with from == to. Expect rejection.',
        },
        {
          id: 'INV-MOVE-003',
          statement: 'A posted movement is immutable; only a reversal may follow it.',
          kind: 'lifecycle',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'critical',
          entity: 'movement',
          how: 'PATCH and DELETE a posted movement. Both must be rejected.',
        },
        {
          id: 'INV-MOVE-004',
          statement: 'A draft movement does not affect stock.',
          kind: 'relation',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'critical',
          entity: 'movement',
          how: 'Create a receipt as draft. Assert the stock balance is unchanged. Then post it and assert it changed.',
        },
        {
          id: 'INV-MOVE-005',
          statement: 'Reversing a posted movement creates a linked counter-movement; the original is kept.',
          kind: 'lifecycle',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'critical',
          entity: 'movement',
          how: 'Post a movement, reverse it, assert the original still exists with status reversed and a counter-movement exists pointing back at it.',
        },
        {
          id: 'INV-MOVE-006',
          statement: 'A movement cannot be posted twice.',
          kind: 'lifecycle',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'critical',
          entity: 'movement',
          how: 'Post a movement, post it again. The second call must fail and must not double-count stock.',
        },
        {
          id: 'INV-MOVE-007',
          statement: 'An issue cannot post if the destination does not hold enough stock.',
          kind: 'relation',
          layer: 'integration',
          enforcedAt: 'app',
          severity: 'critical',
          entity: 'movement',
          how: 'Issue 100 units from a location holding 10. Post must fail and stock must stay at 10.',
        },
      ],
    },

    {
      id: 'stock',
      label: 'Stock balances',
      table: 'stock',
      pk: 'id',
      factory: 'makeStock',
      description: 'Derived ledger. One row per (product, location).',
      fields: [
        { name: 'id', type: 'uuid', required: true, immutable: true },
        { name: 'productId', type: 'uuid', required: true, references: { entity: 'product', onDelete: 'cascade' } },
        { name: 'locationId', type: 'uuid', required: true, references: { entity: 'location', onDelete: 'cascade' } },
        {
          name: 'quantity',
          type: 'decimal',
          required: true,
          default: 0,
          scale: 3,
          description: 'Never negative.',
        },
        { name: 'updatedAt', type: 'datetime', required: true },
      ],
      invariants: [
        {
          id: 'INV-STOCK-001',
          statement: 'A stock balance is never negative.',
          kind: 'entity',
          layer: 'db',
          enforcedAt: 'db',
          severity: 'critical',
          entity: 'stock',
          how: 'CHECK (quantity >= 0). Prove the DB rejects a negative balance, not just the service layer.',
        },
        {
          id: 'INV-STOCK-002',
          statement:
            'Stock equals the sum of posted inbound movements minus the sum of posted outbound movements for that product and location.',
          kind: 'relation',
          layer: 'db',
          severity: 'critical',
          entity: 'stock',
          how: 'After a randomised sequence of receipts and issues, recompute the balance from the movement ledger and compare.',
        },
        {
          id: 'INV-STOCK-003',
          statement:
            'Two concurrent issues against the same product and location cannot drive the balance negative.',
          kind: 'concurrency',
          layer: 'integration',
          severity: 'critical',
          entity: 'stock',
          how: 'Hold 10 units. Fire 2 parallel issues of 10 units each. Exactly one must succeed, and the balance must end at 0, never -10.',
          todo: 'confirm: is the guarantee enforced by a row lock, a serializable transaction, or only by the app check? The test asserts the outcome, not the mechanism.',
        },
        {
          id: 'INV-STOCK-004',
          statement: 'There is at most one stock row per product and location pair.',
          kind: 'entity',
          layer: 'db',
          enforcedAt: 'db',
          severity: 'high',
          entity: 'stock',
          how: 'Unique index on (productId, locationId).',
        },
      ],
    },
  ],

  // ───────────────────────────────────────────────────────────────────────────
  // API - every endpoint the integration and contract tests cover.
  // ───────────────────────────────────────────────────────────────────────────
  api: [
    // Products
    { method: 'GET', path: '/api/products', auth: 'any', entity: 'product', statuses: [200], sideEffects: [], sortable: true, filterable: true, searchable: true, paginated: true },
    { method: 'POST', path: '/api/products', auth: 'role', roles: ['manager', 'admin'], entity: 'product', request: [
      { name: 'sku', type: 'string', required: true, maxLength: 64 },
      { name: 'name', type: 'string', required: true, maxLength: 255 },
      { name: 'price', type: 'decimal', required: true, min: 0, scale: 2 },
      { name: 'categoryId', type: 'uuid' },
    ], statuses: [201], sideEffects: ['product.created'] },
    { method: 'GET', path: '/api/products/:id', auth: 'any', entity: 'product', statuses: [200, 404] },
    { method: 'PATCH', path: '/api/products/:id', auth: 'role', roles: ['manager', 'admin'], entity: 'product', sideEffects: ['product.updated'] },
    { method: 'DELETE', path: '/api/products/:id', auth: 'role', roles: ['admin'], entity: 'product', statuses: [204], sideEffects: ['product.deleted'] },

    // Categories
    { method: 'GET', path: '/api/categories', auth: 'any', entity: 'category', statuses: [200], sideEffects: [], sortable: true, filterable: true },
    { method: 'POST', path: '/api/categories', auth: 'role', roles: ['manager', 'admin'], entity: 'category', request: [
      { name: 'name', type: 'string', required: true, maxLength: 120 },
      { name: 'parentId', type: 'uuid' },
    ], statuses: [201] },
    { method: 'GET', path: '/api/categories/tree', auth: 'any', entity: 'category', statuses: [200], description: 'Nested category tree.' },

    // Media
    { method: 'POST', path: '/api/media', auth: 'role', roles: ['operator', 'manager', 'admin'], entity: 'media', request: [
      { name: 'file', type: 'file', required: true },
      { name: 'altText', type: 'string', maxLength: 255 },
    ], statuses: [201], sideEffects: ['media.uploaded'], notes: 'multipart upload. Enforce size and mime limits at the edge.' },
    { method: 'GET', path: '/api/media/:id', auth: 'any', entity: 'media', statuses: [200, 404] },
    { method: 'DELETE', path: '/api/media/:id', auth: 'role', roles: ['operator', 'manager', 'admin'], entity: 'media', statuses: [204] },

    // Movements
    { method: 'GET', path: '/api/movements', auth: 'any', entity: 'movement', statuses: [200], sortable: true, filterable: true, paginated: true },
    { method: 'POST', path: '/api/movements', auth: 'role', roles: ['operator', 'manager', 'admin'], entity: 'movement', request: [
      { name: 'productId', type: 'uuid', required: true },
      { name: 'fromLocationId', type: 'uuid' },
      { name: 'toLocationId', type: 'uuid' },
      { name: 'quantity', type: 'decimal', required: true, scale: 3 },
      { name: 'kind', type: 'enum', required: true, enum: ['receipt', 'issue', 'transfer', 'adjustment'] },
    ], statuses: [201], sideEffects: ['movement.drafted'] },
    { method: 'POST', path: '/api/movements/:id/post', auth: 'role', roles: ['operator', 'manager', 'admin'], entity: 'movement', statuses: [200, 409], sideEffects: ['movement.posted', 'stock.adjusted'], notes: 'Idempotency: a second post must not double-count stock.' },
    { method: 'POST', path: '/api/movements/:id/reverse', auth: 'role', roles: ['manager', 'admin'], entity: 'movement', statuses: [201], sideEffects: ['movement.reversed', 'stock.adjusted'] },

    // Stock / inventory
    { method: 'GET', path: '/api/stock', auth: 'any', entity: 'stock', statuses: [200], filterable: true, paginated: true, sideEffects: [] },
    { method: 'GET', path: '/api/stock/:productId', auth: 'any', entity: 'stock', statuses: [200], description: 'Balance per location for one product.' },
    { method: 'GET', path: '/api/overview', auth: 'any', statuses: [200], description: 'Dashboard aggregate. Read-only.', sideEffects: [] },
  ],

  // ───────────────────────────────────────────────────────────────────────────
  // UI - one entry per screen. E2E journeys are derived from these.
  // ───────────────────────────────────────────────────────────────────────────
  web: [
    {
      path: '/overview',
      name: 'Overview dashboard',
      roles: ['admin', 'manager', 'operator', 'viewer'],
      criticalElements: ['total stock value', 'low stock count', 'recent movements'],
      a11y: true,
      todo: 'confirm which widgets are actually on the overview and their names.',
    },
    {
      path: '/products',
      name: 'Product list',
      entity: 'product',
      roles: ['admin', 'manager', 'operator', 'viewer'],
      lists: [{ name: 'products', sortable: true, filterable: true, searchable: true, paginated: true }],
      criticalElements: ['search input', 'results table', 'pagination'],
      a11y: true,
    },
    {
      path: '/products/new',
      name: 'Create product',
      entity: 'product',
      roles: ['admin', 'manager'],
      forms: [{
        name: 'product',
        fields: [
          { name: 'sku', type: 'string', required: true, maxLength: 64 },
          { name: 'name', type: 'string', required: true, maxLength: 255 },
          { name: 'price', type: 'decimal', required: true, min: 0, scale: 2 },
        ],
        submit: 'POST /api/products',
        expects: 'Product appears in the list, and the form resets.',
      }],
      a11y: true,
    },
    {
      path: '/products/:id',
      name: 'Product detail',
      entity: 'product',
      roles: ['admin', 'manager', 'operator', 'viewer'],
      criticalElements: ['sku', 'name', 'price', 'stock per location'],
      a11y: true,
    },
    {
      path: '/categories',
      name: 'Category tree',
      entity: 'category',
      roles: ['admin', 'manager', 'viewer'],
      criticalElements: ['tree view'],
      lists: [{ name: 'categories', sortable: false, filterable: false, searchable: false, paginated: false }],
      a11y: true,
      todo: 'confirm: is this a tree view, a flat list, or both?',
    },
    {
      path: '/media',
      name: 'Media library',
      entity: 'media',
      roles: ['admin', 'manager', 'operator'],
      criticalElements: ['upload control', 'media grid'],
      forms: [{
        name: 'upload',
        fields: [{ name: 'file', type: 'file', required: true }],
        submit: 'POST /api/media',
        expects: 'Uploaded file appears in the grid with a preview.',
      }],
      a11y: true,
    },
    {
      path: '/movements',
      name: 'Movement list',
      entity: 'movement',
      roles: ['admin', 'manager', 'operator', 'viewer'],
      lists: [{ name: 'movements', sortable: true, filterable: true, searchable: false, paginated: true }],
      a11y: true,
    },
    {
      path: '/movements/new',
      name: 'Create movement',
      entity: 'movement',
      roles: ['admin', 'manager', 'operator'],
      forms: [{
        name: 'movement',
        fields: [
          { name: 'productId', type: 'uuid', required: true },
          { name: 'fromLocationId', type: 'uuid' },
          { name: 'toLocationId', type: 'uuid' },
          { name: 'quantity', type: 'decimal', required: true, scale: 3 },
          { name: 'kind', type: 'enum', required: true, enum: ['receipt', 'issue', 'transfer', 'adjustment'] },
        ],
        submit: 'POST /api/movements',
        expects: 'Draft movement appears in the list with status draft, and stock is unchanged.',
      }],
      a11y: true,
    },
    {
      path: '/inventory',
      name: 'Inventory balances',
      entity: 'stock',
      roles: ['admin', 'manager', 'operator', 'viewer'],
      lists: [{ name: 'stock', sortable: true, filterable: true, searchable: false, paginated: true }],
      criticalElements: ['balance per product per location'],
      a11y: true,
    },
  ],

  // ───────────────────────────────────────────────────────────────────────────
  // Lifecycles - state machines. E2E and integration tests derive from these.
  // ───────────────────────────────────────────────────────────────────────────
  lifecycles: [
    {
      entity: 'movement',
      states: ['draft', 'posted', 'reversed'],
      initial: 'draft',
      transitions: [
        { from: 'draft', to: 'posted', trigger: 'POST /api/movements/:id/post', role: 'operator', guards: ['quantity > 0', 'sufficient stock for issues', 'product is active'], sideEffects: ['stock.adjusted', 'postedAt.set'] },
        { from: 'posted', to: 'reversed', trigger: 'POST /api/movements/:id/reverse', role: 'manager', guards: ['movement not already reversed'], sideEffects: ['counterMovement.created', 'stock.adjusted'] },
      ],
      terminal: [],
      immutableFrom: ['posted'],
    },
    {
      entity: 'product',
      states: ['active', 'discontinued'],
      initial: 'active',
      transitions: [
        { from: 'active', to: 'discontinued', trigger: 'PATCH /api/products/:id', role: 'manager', guards: ['no open movements'], sideEffects: [] },
        { from: 'discontinued', to: 'active', trigger: 'PATCH /api/products/:id', role: 'admin', guards: [] },
      ],
      terminal: [],
    },
  ],

  // ───────────────────────────────────────────────────────────────────────────
  // Cross-entity invariants. Entity-level ones live on the entity.
  // ───────────────────────────────────────────────────────────────────────────
  invariants: [
    {
      id: 'INV-X-001',
      statement: 'A role that lacks a write permission cannot mutate anything, on any endpoint.',
      kind: 'auth',
      layer: 'integration',
      enforcedAt: 'api',
      severity: 'critical',
      how: 'For every mutating endpoint, call it as the viewer role. Expect 401/403 and assert no row changed.',
    },
    {
      id: 'INV-X-002',
      statement: 'Every unauthenticated request to a protected endpoint returns 401 and leaks no data.',
      kind: 'auth',
      layer: 'integration',
      enforcedAt: 'api',
      severity: 'critical',
      how: 'Call every endpoint with no credentials. Assert 401 and an empty body.',
    },
    {
      id: 'INV-X-003',
      statement: 'A deleted entity is soft-deleted, and the API stops returning it.',
      kind: 'data',
      layer: 'integration',
      enforcedAt: 'app',
      severity: 'high',
      how: 'Delete a product, assert GET returns 404 and the row still exists in the DB.',
      todo: 'confirm: soft delete or hard delete? this changes the whole test shape.',
    },
    {
      id: 'INV-X-004',
      statement: 'No endpoint leaks another tenant/organisation record.',
      kind: 'auth',
      layer: 'integration',
      enforcedAt: 'app',
      severity: 'critical',
      how: 'Create records under two tenants and assert each tenant sees only its own.',
      todo: 'confirm: is this system multi-tenant? if not, delete this invariant.',
    },
    {
      id: 'INV-X-005',
      statement: 'Decimal totals never drift from the sum of their parts.',
      kind: 'money',
      layer: 'unit',
      severity: 'high',
      how: 'Property test: for any set of unit prices and quantities, the computed total equals the sum of exact per-line totals.',
    },
  ],

  nonFunctional: {
    latencyP95Ms: 800,
    errorRateMax: 0.01,
    maxUploadMb: 10,
    concurrencyCritical: ['POST /api/movements/:id/post'],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // The human gate. manifest-lint fails while these are unresolved.
  // ───────────────────────────────────────────────────────────────────────────
  openQuestions: [
    {
      id: 'Q-001',
      question: 'Is the stack React, Vue, or something else, and which ORM and database?',
      why: 'Determines how integration tests bootstrap the database and how E2E selects elements.',
      blocks: ['integration', 'db', 'e2e'],
    },
    {
      id: 'Q-002',
      question: 'Is deleting a product a soft delete or a hard delete?',
      why: 'Changes whether a deleted product is still in the database. The whole delete test family depends on it.',
      blocks: ['integration', 'db'],
    },
    {
      id: 'Q-003',
      question: 'How is stock concurrency guaranteed - row lock, serializable transaction, or optimistic version counter?',
      why: 'The test asserts the outcome (balance never negative), but the setup must match the mechanism to avoid a flaky test.',
      blocks: ['integration'],
    },
    {
      id: 'Q-004',
      question: 'Does the system support multiple warehouses plus a catalog hierarchy, or a single warehouse?',
      why: 'If there is one warehouse, location handling can be much simpler and the tests should reflect that.',
      blocks: ['integration', 'e2e'],
    },
    {
      id: 'Q-005',
      question: 'What is the authentication mechanism - session cookie, JWT, or an external provider?',
      why: 'Determines how the test harness signs in as each role.',
      blocks: ['integration', 'e2e'],
    },
    {
      id: 'Q-006',
      question: 'Is there an existing OpenAPI spec, and is it generated or hand-written?',
      why: 'If generated, schemathesis can fuzz the real spec for free. If hand-written, it must be kept in sync with the code.',
      blocks: ['perf'],
    },
    {
      id: 'Q-007',
      question: 'Which media mime types are allowed, and what is the maximum upload size?',
      why: 'The upload test asserts the exact allowlist boundary.',
      blocks: ['integration', 'e2e'],
    },
    {
      id: 'Q-008',
      question: 'Is the system multi-tenant?',
      why: 'If not, INV-X-004 should be removed rather than tested.',
      blocks: ['integration'],
    },
  ],
};
