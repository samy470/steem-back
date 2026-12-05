import express from 'express'
import type { Router } from 'express'
import { register, login, getGames, searchGames, getGameById, getMe, getWishlist, addToWishlist, removeFromWishlist, createOrder, getMyOrders } from '../controller/Controller.ts'

export const router: Router = express.Router()

router.post('/register', register)
router.post('/login', login)

router.get('/getGames', getGames)

router.get('/searchGames', searchGames)
router.get('/getGameById/:id', getGameById)

router.get('/getMe', getMe)
router.get('/getWishlist', getWishlist)
router.post('/addToWishlist/:gameId', addToWishlist)
router.delete('/removeFromWishlist/:gameId', removeFromWishlist)
router.post('/createOrder', createOrder)
router.get('/getMyOrders', getMyOrders)