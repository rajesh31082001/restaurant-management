import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { MenuModule } from '../menu/menu.module.js';
import { TablesModule } from '../tables/tables.module.js';
import { CustomerOrdersController } from './customer-orders.controller.js';
import { DeliveryOrdersController } from './delivery-orders.controller.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({
  imports: [TablesModule, MenuModule, InventoryModule],
  controllers: [
    CustomerOrdersController,
    DeliveryOrdersController,
    OrdersController,
  ],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
