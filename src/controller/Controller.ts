import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import prisma from "../models/prisma.ts";
import { Prisma } from "../../generated/prisma/client.ts";

const getAuth = (req: Request): { id: number; role: string } | null => {
  const token = req.header("Authorization")?.replace("Bearer ", "");
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET as string) as { id: number, role: string };
  } catch {
    return null;
  }
};

const parseId = (value: unknown) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Register
export const register = async (req: Request, res: Response) => {
  try {
    const { username, email, password, role } = req.body;

    if (!username || !email || !password || !role) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (!["admin", "publisher", "customer"].includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ username }, { email }]
      }
    });

    if (existingUser) {
      if (existingUser.email === email) {
        return res.status(409).json({ message: "Email already registered" });
      }

      return res.status(409).json({ message: "Username already taken" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        username,
        email,
        password: hashedPassword,
        role
      },
      select: {
        id: true,
        username: true,
        email: true,
        role: true
      }
    });

    return res.status(201).json(user);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Registration failed" });
  }
};

// Login
export const login = async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ message: "Username and password are required" });
    }

    const user = await prisma.user.findUnique({
      where: { username }
    });

    if (!user) {
      return res.status(401).json({ message: "Invalid username or password" });
    }

    const validPassword = await bcrypt.compare(password, user.password);

    if (!validPassword) {
      return res.status(401).json({ message: "Invalid username or password" });
    }

    const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET as string, { expiresIn: "7d" });
    return res.json({ token, user: { id: user.id, username: user.username, role: user.role } });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Login failed" });
  }
};

// Get all games
export const getGames = async (req: Request, res: Response) => {
  try {
    const games = await prisma.game.findMany();

    return res.json(games);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to fetch games" });
  }
};

// Search games
export const searchGames = async (req: Request, res: Response) => {
  try {
    const q = req.query.q;

    if (typeof q !== "string" || !q.trim()) {
      return res.status(400).json({ message: "Search query is required" });
    }

    const games = await prisma.game.findMany({
      where: {
        name: {
          contains: q.trim(),
          mode: "insensitive"
        }
      }
    });

    return res.json(games);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to search games" });
  }
};

// Get game by ID
export const getGameById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (typeof id !== "string" || !/^\d+$/.test(id)) {
      return res.status(400).json({ message: "Invalid game ID" });
    }

    const game = await prisma.game.findUnique({
      where: { id: Number(id) }
    });

    if (!game) {
      return res.status(404).json({ message: "Game not found" });
    }

    return res.json(game);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to fetch game" });
  }
};

// Get my profile
export const getMe = async (req: Request, res: Response) => {
  try {
    const userId = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Not logged in" });

    const user = await prisma.user.findUnique({
      where: { id: userId.id },
      select: { id: true, username: true, email: true, role: true },
    });
    if (!user) return res.status(404).json({ message: "User not found" });

    return res.json(user);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to fetch profile" });
  }
};

// Get my wishlist
export const getWishlist = async (req: Request, res: Response) => {
  try {
    const userId = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Not logged in" });

    const items = await prisma.wishlistItem.findMany({
      where: { userId: userId.id },
      include: { game: true },
      orderBy: { createdAt: "desc" },
    });

    return res.json(items.map((i) => i.game));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to fetch wishlist" });
  }
};

// Add to wishlist
export const addToWishlist = async (req: Request, res: Response) => {
  try {
    const userId = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Not logged in" });

    const gameId = parseId(req.params.gameId);
    if (!gameId) return res.status(400).json({ message: "Invalid game ID" });

    const game = await prisma.game.findUnique({ where: { id: gameId } });
    if (!game) return res.status(404).json({ message: "Game not found" });

    await prisma.wishlistItem.upsert({
      where: { userId_gameId: { userId: userId.id, gameId } },
      update: {},
      create: { userId: userId.id, gameId },
    });

    return res.status(201).json({ message: "Added to wishlist" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to add to wishlist" });
  }
};

export const removeFromWishlist = async (req: Request, res: Response) => {
  try {
    const userId = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Not logged in" });

    const gameId = parseId(req.params.gameId);
    if (!gameId) return res.status(400).json({ message: "Invalid game ID" });

    await prisma.wishlistItem.deleteMany({ where: { userId: userId.id, gameId } });

    return res.json({ message: "Removed from wishlist" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to remove from wishlist" });
  }
};

export const createOrder = async (req: Request, res: Response) => {
  try {
    const userId = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Not logged in" });

    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Your cart is empty" });
    }

    const lines = [];
    let total = 0;
    for (const item of items) {
      const gameId = parseId(item.gameId);
      const quantity = Number(item.quantity ?? 1);
      if (!gameId || !Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ message: "Invalid cart item" });
      }

      const game = await prisma.game.findUnique({ where: { id: gameId } });
      if (!game) return res.status(404).json({ message: "Game not found" });

      const price = Math.round(parseFloat(game.price) * (1 - (game.discount ?? 0) / 100));
      total += price * quantity;
      lines.push({ gameId, price, quantity });
    }

    const order = await prisma.order.create({
      data: { userId: userId.id, total, items: { create: lines } },
      include: { items: { include: { game: true } } },
    });

    return res.status(201).json(order);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to create order" });
  }
};

// Get my orders
export const getMyOrders = async (req: Request, res: Response) => {
  try {
    const userId = getAuth(req);
    if (!userId) return res.status(401).json({ message: "Not logged in" });

    const orders = await prisma.order.findMany({
      where: { userId: userId.id },
      orderBy: { createdAt: "desc" },
      include: { items: { include: { game: true } } },
    });

    return res.json(orders);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to fetch orders" });
  }
};

// ---------- ADMIN ----------

export const getUsers = async (req: Request, res: Response) => {
  try {
    const auth = getAuth(req);
    if (!auth) return res.status(401).json({ message: "Not logged in" });
    if (auth.role !== "admin") return res.status(403).json({ message: "Admins only" });

    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const users = await prisma.user.findMany({
      where: search
        ? { OR: [{ username: { contains: search, mode: "insensitive" } }, { email: { contains: search, mode: "insensitive" } }] }
        : {},
      select: { id: true, username: true, email: true, role: true, status: true },
      orderBy: { id: "desc" },
    });

    return res.json(users);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Failed to fetch users" });
  }
};