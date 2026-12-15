export type Category = "electronics" | "apparel" | "home" | "groceries";
export const CATEGORIES = ["electronics", "apparel", "home", "groceries"] as const;

export interface Product {
  id: string;
  name: string;
  category: Category;
  price: number;
  inStock: boolean;
}

export const PRODUCTS: Product[] = [
  { id: "P-1001", name: "Wireless Noise-Cancelling Headphones", category: "electronics", price: 199.99, inStock: true },
  { id: "P-1002", name: "4K Action Camera", category: "electronics", price: 149.5, inStock: true },
  { id: "P-1003", name: "USB-C Fast Charger 65W", category: "electronics", price: 34.99, inStock: true },
  { id: "P-1004", name: "Mechanical Keyboard", category: "electronics", price: 89.0, inStock: false },
  { id: "P-2001", name: "Classic Denim Jacket", category: "apparel", price: 79.9, inStock: true },
  { id: "P-2002", name: "Running Shoes", category: "apparel", price: 120.0, inStock: true },
  { id: "P-2003", name: "Merino Wool Socks (3-pack)", category: "apparel", price: 24.0, inStock: true },
  { id: "P-3001", name: "Ceramic Coffee Mug Set", category: "home", price: 29.95, inStock: true },
  { id: "P-3002", name: "Robot Vacuum Cleaner", category: "home", price: 249.0, inStock: true },
  { id: "P-3003", name: "Bamboo Cutting Board", category: "home", price: 19.5, inStock: true },
  { id: "P-4001", name: "Organic Arabica Coffee Beans 1kg", category: "groceries", price: 18.75, inStock: true },
  { id: "P-4002", name: "Extra Virgin Olive Oil 500ml", category: "groceries", price: 12.4, inStock: true },
];

export interface Order {
  orderId: string;
  /** Okta `sub` of the owner. "*" = demo order visible to any authenticated user. */
  ownerSub: string;
  status: "processing" | "shipped" | "out_for_delivery" | "delivered";
  carrier: string;
  trackingNumber: string;
  eta: string;
  items: { product_id: string; quantity: number }[];
  total: number;
  events: { at: string; event: string }[];
}

export const ORDERS: Order[] = [
  {
    orderId: "ORD-1001",
    ownerSub: "*", // works out of the box for any valid test user
    status: "shipped",
    carrier: "UPS",
    trackingNumber: "1Z999AA10123456784",
    eta: "2026-12-18",
    items: [{ product_id: "P-1001", quantity: 1 }],
    total: 199.99,
    events: [
      { at: "2026-12-10T09:12:00Z", event: "Order placed" },
      { at: "2026-12-11T14:30:00Z", event: "Packed" },
      { at: "2026-12-12T08:05:00Z", event: "Shipped" },
    ],
  },
  {
    orderId: "ORD-1002",
    ownerSub: "00u_someone_else",
    status: "delivered",
    carrier: "FedEx",
    trackingNumber: "794644790138",
    eta: "2026-12-01",
    items: [{ product_id: "P-2002", quantity: 2 }],
    total: 240.0,
    events: [{ at: "2026-12-01T17:00:00Z", event: "Delivered" }],
  },
];

/** Orders created via create_cart_checkout live here for the process lifetime. */
export const createdOrders: Order[] = [];
