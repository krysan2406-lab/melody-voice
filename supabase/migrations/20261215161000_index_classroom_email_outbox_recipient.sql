-- Cover the recipient foreign key used for account deletion and recipient lookups.
create index if not exists classroom_message_email_outbox_recipient_user_id_idx
  on private.classroom_message_email_outbox (recipient_user_id);
