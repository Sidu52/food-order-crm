import { Schema, model, type Document, type Model, type Types } from "mongoose";

export interface IProduct extends Document {
  name: string;
  categoryId: Types.ObjectId;
  description?: string;
  pricePaise: number;
  isAvailable: boolean;
  imageUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: true,
      index: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    pricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "pricePaise must be an integer amount in paise",
      },
    },
    isAvailable: {
      type: Boolean,
      required: true,
      default: true,
      index: true,
    },
    imageUrl: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

productSchema.index({ name: 1, categoryId: 1 });

export const Product: Model<IProduct> = model<IProduct>(
  "Product",
  productSchema,
  "products"
);
