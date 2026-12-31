import { z } from '@hono/zod-openapi';

/**
 * A plan as it is saved. Lengths are in centimetres, angles in degrees, and
 * the y axis goes down. The front takes its types from here (orval).
 */
const Id = z.string().min(1).max(40);
const Coordinate = z.number().min(-100_000).max(100_000);
const Length = z.number().min(0).max(10_000);

export const Point = z
  .object({ x: Coordinate, y: Coordinate })
  .openapi('Point');

export const Opening = z
  .object({
    id: Id,
    kind: z.enum(['door', 'window', 'french', 'passage']),
    edge: z.int().min(0).max(99).openapi({
      description: 'Wall of the room: from the corner `edge` to the next one.',
    }),
    offset: Length.openapi({ description: 'From the first corner.' }),
    width: Length,
    hinge: z.enum(['start', 'end']),
    inward: z.boolean().openapi({ description: 'Opens into its own room.' }),
    sill: Length.optional(),
    height: Length.optional(),
  })
  .openapi('Opening');

export const Room = z
  .object({
    id: Id,
    name: z.string().max(60),
    type: z.enum([
      'sejour',
      'chambre',
      'cuisine',
      'sdb',
      'wc',
      'bureau',
      'entree',
      'couloir',
      'dressing',
      'loggia',
      'autre',
    ]),
    points: z.array(Point).min(3).max(100).openapi({
      description: 'Inner corners of the room, clockwise on the plan.',
    }),
    openings: z.array(Opening).max(50),
  })
  .openapi('Room');

export const Item = z
  .object({
    id: Id,
    type: z.string().min(1).max(40),
    name: z.string().max(80),
    x: Coordinate,
    y: Coordinate,
    width: Length,
    depth: Length,
    height: Length,
    rotation: z.number().min(-360).max(360),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    fixed: z.boolean(),
    on: Id.optional().openapi({ description: 'Item this one stands on.' }),
  })
  .openapi('Item');

export const PlanDocument = z
  .object({
    version: z.literal(2),
    north: z.number().min(-360).max(360),
    ceiling: z.number().min(100).max(1_000),
    rooms: z.array(Room).max(100),
    items: z.array(Item).max(1_000),
  })
  .openapi('PlanDocument');

export type PlanDocument = z.infer<typeof PlanDocument>;

const PlanName = z.string().trim().min(1).max(80);
const Timestamp = z.string().openapi({ format: 'date-time' });

export const PlanSummary = z
  .object({
    id: z.uuid(),
    name: z.string(),
    updatedAt: Timestamp,
    outline: z.array(z.array(Point)).openapi({
      description: 'Corners of each room, to draw a thumbnail.',
    }),
    itemCount: z.int(),
  })
  .openapi('PlanSummary');

export const Plan = z
  .object({
    id: z.uuid(),
    name: z.string(),
    revision: z.int(),
    updatedAt: Timestamp,
    document: PlanDocument,
  })
  .openapi('Plan');

export const NewPlan = z
  .object({ name: PlanName, document: PlanDocument })
  .openapi('NewPlan');

export const PlanChange = z
  .object({
    revision: z.int().openapi({ description: 'Revision the change is from.' }),
    name: PlanName.optional(),
    document: PlanDocument.optional(),
  })
  .openapi('PlanChange');

export const PlanParams = z.object({ id: z.uuid() });
