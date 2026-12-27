/** What a message is for. message-api's log groups costs by it; callers say which one they send. */
export const MESSAGE_PURPOSES = [
  "signup_code",
  "password_setup_code",
  "login_code",
  "password_reset_code",
  "email_login_code",
  "email_link_code",
  "test",
] as const;

export type MessagePurpose = (typeof MESSAGE_PURPOSES)[number];
