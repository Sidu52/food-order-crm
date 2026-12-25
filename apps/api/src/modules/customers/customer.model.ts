import { Schema, model, type Document, type Model, type Types } from "mongoose";

export interface ICustomerAddress {
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode?: string;
  landmark?: string;
}

export interface ICustomer extends Document {
  userId?: Types.ObjectId;
  name: string;
  phone: string;
  address?: ICustomerAddress;
  createdAt: Date;
  updatedAt: Date;
}

const addressSchema = new Schema<ICustomerAddress>(
  {
    line1: { type: String, required: true, trim: true, maxlength: 200 },
    line2: { type: String, trim: true, maxlength: 200 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
    postalCode: { type: String, trim: true, maxlength: 20 },
    landmark: { type: String, trim: true, maxlength: 160 },
  },
  { _id: false }
);

const customerSchema = new Schema<ICustomer>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      unique: true,
      sparse: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    phone: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 20,
    },
    address: {
      type: addressSchema,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

customerSchema.index({ name: 1 });

export const Customer: Model<ICustomer> = model<ICustomer>(
  "Customer",
  customerSchema,
  "customers"
);
