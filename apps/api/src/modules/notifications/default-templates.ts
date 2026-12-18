import {
  NotificationCategory,
  NotificationEventType,
} from '../../generated/prisma/enums.js';

export interface DefaultNotificationTemplateSpec {
  eventType: NotificationEventType;
  category: NotificationCategory;
  metaTemplateName: string;
  bodyText: string;
  variableOrder: string[];
}

export const DEFAULT_WHATSAPP_TEMPLATES: Record<
  NotificationEventType,
  DefaultNotificationTemplateSpec
> = {
  [NotificationEventType.ORDER_CONFIRMATION]: {
    eventType: NotificationEventType.ORDER_CONFIRMATION,
    category: NotificationCategory.UTILITY,
    metaTemplateName: 'order_confirmation_v1',
    bodyText:
      'Order {{order_number}} received for Table {{table}}. Ready in about {{ready_in}} minutes.',
    variableOrder: ['order_number', 'table', 'ready_in'],
  },
  [NotificationEventType.ORDER_ACCEPTED]: {
    eventType: NotificationEventType.ORDER_ACCEPTED,
    category: NotificationCategory.UTILITY,
    metaTemplateName: 'order_accepted_v1',
    bodyText:
      'Kitchen accepted order {{order_number}} for Table {{table}}. Estimated prep: {{ready_in}} minutes.',
    variableOrder: ['order_number', 'table', 'ready_in'],
  },
  [NotificationEventType.ORDER_PREPARING]: {
    eventType: NotificationEventType.ORDER_PREPARING,
    category: NotificationCategory.UTILITY,
    metaTemplateName: 'order_preparing_v1',
    bodyText:
      'Your food for order {{order_number}} (Table {{table}}) is now being prepared.',
    variableOrder: ['order_number', 'table'],
  },
  [NotificationEventType.ORDER_READY]: {
    eventType: NotificationEventType.ORDER_READY,
    category: NotificationCategory.UTILITY,
    metaTemplateName: 'order_ready_v1',
    bodyText:
      'Order {{order_number}} for Table {{table}} is ready and on its way to your table!',
    variableOrder: ['order_number', 'table'],
  },
  [NotificationEventType.WAITER_ALERT]: {
    eventType: NotificationEventType.WAITER_ALERT,
    category: NotificationCategory.STAFF_ALERT,
    metaTemplateName: 'staff_waiter_alert_v1',
    bodyText: 'Table {{table}} needs help. Note: {{reason}}',
    variableOrder: ['table', 'reason'],
  },
  [NotificationEventType.LOW_STOCK_ALERT]: {
    eventType: NotificationEventType.LOW_STOCK_ALERT,
    category: NotificationCategory.STAFF_ALERT,
    metaTemplateName: 'low_stock_alert_v1',
    bodyText:
      'Low stock alert at {{branch_name}}: {{item_name}} remaining {{quantity}} {{unit}} (reorder threshold: {{reorder_level}} {{unit}}).',
    variableOrder: ['branch_name', 'item_name', 'quantity', 'unit', 'reorder_level'],
  },
  [NotificationEventType.DAILY_SALES_REPORT]: {
    eventType: NotificationEventType.DAILY_SALES_REPORT,
    category: NotificationCategory.STAFF_ALERT,
    metaTemplateName: 'daily_sales_report_v1',
    bodyText:
      'Daily closing summary for {{branch_name}} ({{summary_date}}): Orders {{total_orders}}, Net Collected Rs {{net_collected}}, Gross Sales Rs {{gross_sales}}.',
    variableOrder: ['branch_name', 'summary_date', 'total_orders', 'net_collected', 'gross_sales'],
  },
  [NotificationEventType.BILL_NOTIFICATION]: {
    eventType: NotificationEventType.BILL_NOTIFICATION,
    category: NotificationCategory.UTILITY,
    metaTemplateName: 'bill_ready_v1',
    bodyText:
      'Your GST invoice {{invoice_number}} for Table {{table}} totaling Rs {{amount}} is ready.',
    variableOrder: ['invoice_number', 'table', 'amount'],
  },
  [NotificationEventType.PAYMENT_CONFIRMATION]: {
    eventType: NotificationEventType.PAYMENT_CONFIRMATION,
    category: NotificationCategory.UTILITY,
    metaTemplateName: 'payment_confirmation_v1',
    bodyText:
      'Thank you! Paid Rs {{amount}} for Table {{table}}. Invoice: {{invoice_number}}.',
    variableOrder: ['amount', 'table', 'invoice_number'],
  },
  [NotificationEventType.RECEIPT_DELIVERY]: {
    eventType: NotificationEventType.RECEIPT_DELIVERY,
    category: NotificationCategory.UTILITY,
    metaTemplateName: 'receipt_delivery_v1',
    bodyText:
      'Thank you! Paid Rs {{amount}} for Table {{table}}. Receipt: {{receipt_url}}',
    variableOrder: ['amount', 'table', 'receipt_url'],
  },
  [NotificationEventType.FEEDBACK_REQUEST]: {
    eventType: NotificationEventType.FEEDBACK_REQUEST,
    category: NotificationCategory.UTILITY,
    metaTemplateName: 'feedback_request_v1',
    bodyText:
      'How was your meal at {{restaurant_name}}? Please share your rating from 1 to 5.',
    variableOrder: ['restaurant_name'],
  },
  [NotificationEventType.SERVICE_RECOVERY_ALERT]: {
    eventType: NotificationEventType.SERVICE_RECOVERY_ALERT,
    category: NotificationCategory.SERVICE_RECOVERY,
    metaTemplateName: 'owner_service_recovery_v1',
    bodyText:
      'Service recovery alert for Table {{table}} ({{branch_name}}): Rating {{rating}}/5 — {{comment}}',
    variableOrder: ['table', 'branch_name', 'rating', 'comment'],
  },
  [NotificationEventType.PROMOTIONAL_CAMPAIGN]: {
    eventType: NotificationEventType.PROMOTIONAL_CAMPAIGN,
    category: NotificationCategory.MARKETING,
    metaTemplateName: 'promo_campaign_v1',
    bodyText: '{{restaurant_name}}: {{offer_message}}',
    variableOrder: ['restaurant_name', 'offer_message'],
  },
};
