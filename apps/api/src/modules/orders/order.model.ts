import { Schema, model, type Document, type Model, type Types } from "mongoose";
import {
  ALL_ORDER_STATUSES,
  ORDER_STATUS,
  type OrderStatus,
} from "../../constants/orderStatus";
import {
  ALL_PAYMENT_METHODS,
  ALL_PAYMENT_STATUSES,
  ALL_PAYMENT_TIMINGS,
  PAYMENT_STATUS,
  PAYMENT_TIMING,
  type PaymentMethod,
  type PaymentStatus,
  type PaymentTiming,
} from "../../constants/payment";

export interface IOrderItemSnapshot {
  productId: Types.ObjectId;
  nameSnapshot: string;
  unitPricePaiseSnapshot: number;
  quantity: number;
  lineTotalPaise: number;
}

export interface IOrderStatusHistoryEntry {
  status: OrderStatus;
  changedByUserId: Types.ObjectId;
  reason?: string;
  changedAt: Date;
}

export interface IOrder extends Document {
  orderNumber: string;
  customerId: Types.ObjectId;
  items: IOrderItemSnapshot[];
  subtotalPaise: number;
  chargesPaise: number;
  totalPaise: number;
  status: OrderStatus;
  statusHistory: IOrderStatusHistoryEntry[];
  cancellationReason?: string;
  notes?: string;
  paymentMethod?: PaymentMethod;
  paymentTiming: PaymentTiming;
  paymentStatus: PaymentStatus;
  activePaymentId?: Types.ObjectId;
  latestPaymentReference?: string;
  latestPaymentRejectionReason?: string;
  paymentVerifiedAt?: Date;
  idempotencyKey?: string;
  createdByUserId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const orderItemSchema = new Schema<IOrderItemSnapshot>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    nameSnapshot: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    unitPricePaiseSnapshot: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "unitPricePaiseSnapshot must be an integer",
      },
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "quantity must be a positive integer",
      },
    },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "lineTotalPaise must be an integer",
      },
    },
  },
  { _id: false }
);

const statusHistorySchema = new Schema<IOrderStatusHistoryEntry>(
  {
    status: {
      type: String,
      enum: ALL_ORDER_STATUSES,
      required: true,
    },
    changedByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    changedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { _id: false }
);

const orderSchema = new Schema<IOrder>(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 40,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (items: IOrderItemSnapshot[]) => items.length > 0,
        message: "Order must contain at least one item",
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "subtotalPaise must be an integer",
      },
    },
    chargesPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "chargesPaise must be an integer",
      },
    },
    totalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "totalPaise must be an integer",
      },
    },
    status: {
      type: String,
      enum: ALL_ORDER_STATUSES,
      required: true,
      default: ORDER_STATUS.NEW,
      index: true,
    },
    statusHistory: {
      type: [statusHistorySchema],
      required: true,
      default: [],
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    paymentMethod: {
      type: String,
      enum: ALL_PAYMENT_METHODS,
    },
    paymentTiming: {
      type: String,
      enum: ALL_PAYMENT_TIMINGS,
      required: true,
      default: PAYMENT_TIMING.PAY_AFTER_DELIVERY,
    },
    paymentStatus: {
      type: String,
      enum: ALL_PAYMENT_STATUSES,
      required: true,
      default: PAYMENT_STATUS.UNPAID,
      index: true,
    },
    activePaymentId: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
    },
    latestPaymentReference: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    latestPaymentRejectionReason: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    paymentVerifiedAt: {
      type: Date,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 120,
      unique: true,
      sparse: true,
    },
    createdByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1, status: 1 });

export const Order: Model<IOrder> = model<IOrder>("Order", orderSchema, "orders");
