import twilio from 'twilio';

/** Validate a Twilio webhook with the configured Auth Token and the exact public request URL. */
export function isValidTwilioRequest({ authToken, signature, url, params }) {
  if (!authToken || !signature || !url || !params || typeof params !== 'object') return false;
  return twilio.validateRequest(authToken, signature, url, params);
}
