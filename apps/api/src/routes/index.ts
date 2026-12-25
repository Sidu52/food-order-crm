import { Router } from "express";
import { auditRouter } from "../modules/audit/audit.routes";
import { authRouter } from "../modules/auth/auth.routes";
import { categoryRouter } from "../modules/categories/category.routes";
import { customerRouter } from "../modules/customers/customer.routes";
import { dashboardRouter } from "../modules/dashboard/dashboard.routes";
import { orderRouter } from "../modules/orders/order.routes";
import { paymentRouter } from "../modules/payments/payment.routes";
import { productRouter } from "../modules/products/product.routes";
import { userRouter } from "../modules/users/user.routes";
import { healthRouter } from "./health.routes";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/categories", categoryRouter);
apiRouter.use("/products", productRouter);
apiRouter.use("/customers", customerRouter);
apiRouter.use("/orders", orderRouter);
apiRouter.use("/payments", paymentRouter);
apiRouter.use("/audit-logs", auditRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/users", userRouter);
