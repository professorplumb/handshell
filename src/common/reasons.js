/** Why signing or the camera stopped, in words for the person. */
const BUSY = 'Sign-Speak is busy. Try again in a few minutes.'
const REASONS = {
  invalid_invite: 'That invite code is not right. Check it and try again.',
  invites_unavailable: 'Invite codes are not set up on this server yet.',
  too_many_attempts: 'Too many sessions started. Wait a while, then try again.',
  server_unreachable: 'Handshell ASL could not reach its server. Check your internet connection, then try again.',
  network_failed: 'The network request failed. Check your internet connection, then try again.',
  no_access: 'Enter your invite code or API key to continue.',
  invalid_api_key: 'Sign-Speak did not accept that API key. Check that you copied all of it.',
  rate_limited: 'Sign-Speak is refusing requests from this computer for now, after too many tries. Wait a few minutes, then try again.',
  sign_speak_timeout: 'Sign-Speak is not answering. Try again in a minute.',
  wrong_key_type: 'That is not the right kind of key. Use one that starts with s8k_sk_.',
  insufficient_credits: 'The Sign-Speak account is out of credits.',
  quota_exceeded: 'The Sign-Speak account has reached its limit.',
  too_many_waiting: BUSY,
  waiting_timeout: BUSY,
  overloaded: BUSY,
  connection_lost: 'The connection to Sign-Speak was lost. Turn signing on to reconnect.',
  idle: 'Signing turned off after 5 minutes without any signing.',
  connect_timeout: 'Handshell ASL could not connect to Sign-Speak after several tries. It may not be answering right now. Wait a minute, then turn signing on again. If that does not help, check your internet connection.',
  camera_timeout: 'The camera is not sending any video. Close other apps that use it, then try again.',
  camera_lost: 'The camera was disconnected.',
  NotAllowedError: 'Camera access is blocked. Allow it in your browser settings, then try again.',
  NotFoundError: 'No camera was found.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
}
const ACCESS_REASONS = ['invalid_invite', 'no_access', 'invalid_api_key', 'wrong_key_type']

export const explain = (reason, next = 'Turn signing on to try again.') =>
  REASONS[reason] ?? `Something went wrong (${reason}). ${next}`
export const isAccessProblem = reason => ACCESS_REASONS.includes(reason)
