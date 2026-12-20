import { Prisma } from '../../generated/prisma/client.js';

export const KITCHEN_TICKET_SELECT = {
  id: true,
  restaurantId: true,
  branchId: true,
  orderId: true,
  stationId: true,
  ticketNumber: true,
  status: true,
  estimatedPrepMinutes: true,
  acceptedAt: true,
  startedAt: true,
  readyAt: true,
  servedAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  station: {
    select: {
      id: true,
      name: true,
      code: true,
    },
  },
  order: {
    select: {
      id: true,
      orderNumber: true,
      orderType: true,
      deliveryAddress: true,
      status: true,
      specialInstructions: true,
      placedAt: true,
      table: {
        select: {
          id: true,
          tableNumber: true,
          label: true,
          floorArea: true,
        },
      },
    },
  },
  items: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      orderItemId: true,
      status: true,
      orderItem: {
        select: {
          id: true,
          itemName: true,
          variantName: true,
          quantity: true,
          specialInstructions: true,
          addons: {
            select: {
              id: true,
              addonName: true,
              quantity: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.KitchenTicketSelect;

export type SelectedKitchenTicket = Prisma.KitchenTicketGetPayload<{
  select: typeof KITCHEN_TICKET_SELECT;
}>;
