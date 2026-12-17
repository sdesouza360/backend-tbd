import { sendContactUsEmail, sendDemoAccessEmail } from "../utils/sendEmail.js";
import DemoLead from "../models/demoLead.model.js";

/**
 * Handle Contact Us form submission
 */
export const submitContactForm = async (req, res) => {
  try {
    const { firstName, lastName, email, phone, message } = req.body;

    // Basic validation
    if (!firstName || !lastName || !email || !message) {
      return res.status(400).json({
        success: false,
        message: "First name, last name, email, and message are required fields."
      });
    }

    // Call the email utility to send the email
    await sendContactUsEmail({ firstName, lastName, email, phone, message });

    return res.status(200).json({
      success: true,
      message: "Contact form submitted successfully"
    });
  } catch (error) {
    console.error("Error in submitContactForm:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while processing the contact form"
    });
  }
};

/**
 * Handle Explore Demo work email gate submission
 */
export const submitDemoAccess = async (req, res) => {
  try {
    const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    if (!rawEmail || !emailRegex.test(rawEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid business email address.",
      });
    }

    const clean = (val) => (typeof val === "string" ? val.trim() : "");

    const leadPayload = {
      fullName: clean(req.body?.fullName),
      email: rawEmail,
      company: clean(req.body?.company),
      industry: clean(req.body?.industry),
      companySize: clean(req.body?.companySize),
      initiative: clean(req.body?.initiative),
      source: "explore-demo",
    };

    const savedLead = await DemoLead.create(leadPayload);

    try {
      await sendDemoAccessEmail(leadPayload);
    } catch (emailErr) {
      console.error("DemoLead saved, but notification email failed:", emailErr);
    }

    return res.status(200).json({
      success: true,
      message: "Demo access recorded successfully",
      data: { id: savedLead._id },
    });
  } catch (error) {
    console.error("Error in submitDemoAccess:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error while recording demo access",
    });
  }
};
