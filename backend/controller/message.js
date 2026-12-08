const Messages = require("../model/messages");
const ErrorHandler = require("../utils/ErrorHandler");
const catchAsyncErrors = require("../middleware/catchAsyncErrors");
const express = require("express");
const cloudinary = require("cloudinary");
const Conversation = require("../model/conversation");
const v = require("../utils/validate");
const { isUserOrSeller } = require("../middleware/auth");
const router = express.Router();

// create new message
router.post(
  "/create-new-message",
  isUserOrSeller,
  catchAsyncErrors(async (req, res, next) => {
    try {
      const messageData = req.body;

      // sender is always the logged-in participant of this conversation
      const convo = await Conversation.findOne({ _id: req.body.conversationId, members: req.actor.id });
      if (!convo) return next(new ErrorHandler("Conversation not found", 404));
      req.body.sender = req.actor.id;

      if (typeof req.body.text === "string" && req.body.text.length > 2000) {
        return next(new ErrorHandler("Message is too long", 400));
      }
      if (req.body.images) {
        v.imageDataUrl(req.body.images, "Message image");
        const myCloud = await cloudinary.v2.uploader.upload(req.body.images, {
          folder: "messages",
        });
        messageData.images = {
          public_id: myCloud.public_id,
          url: myCloud.secure_url,
        };
      }

      messageData.conversationId = req.body.conversationId;
      messageData.sender = req.body.sender;
      messageData.text = req.body.text;

      const message = new Messages({
        conversationId: messageData.conversationId,
        text: messageData.text,
        sender: messageData.sender,
        images: messageData.images ? messageData.images : undefined,
      });

      await message.save();

      res.status(201).json({
        success: true,
        message,
      });
    } catch (error) {
      return next(error instanceof ErrorHandler ? error : new ErrorHandler(error.message, 500));
    }
  })
);

// get all messages with conversation id
router.get(
  "/get-all-messages/:id",
  isUserOrSeller,
  catchAsyncErrors(async (req, res, next) => {
    try {
      const convo = await Conversation.findOne({ _id: req.params.id, members: req.actor.id });
      if (!convo) return next(new ErrorHandler("Conversation not found", 404));
      const messages = await Messages.find({
        conversationId: req.params.id,
      });

      res.status(200).json({
        success: true,
        messages,
      });
    } catch (error) {
      return next(error instanceof ErrorHandler ? error : new ErrorHandler(error.message, 500));
    }
  })
);

module.exports = router;
