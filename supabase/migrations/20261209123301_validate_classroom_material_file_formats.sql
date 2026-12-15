
alter table public.classroom_materials
  drop constraint if exists classroom_materials_supported_extension_check;
alter table public.classroom_materials
  add constraint classroom_materials_supported_extension_check
  check (
    file_name is null
    or lower(file_name) ~ '\.(pdf|doc|docx|odt|rtf|txt|md|ppt|pptx|xls|xlsx|csv|mp3|wav|m4a|aac|ogg|oga|flac|aiff|aif|opus|mp4|mov|m4v|webm|png|jpg|jpeg|webp|heic|svg|musicxml|xml|mxl|mscz|mscx|sib|mus|musx|ly|abc|gp|gp3|gp4|gp5|gp6|gp7|gp8|mid|midi|zip|rar|7z)$'
  );

alter table public.classroom_materials
  drop constraint if exists classroom_materials_external_url_protocol_check;
alter table public.classroom_materials
  add constraint classroom_materials_external_url_protocol_check
  check (external_url is null or external_url ~* '^https?://');

update storage.buckets
set allowed_mime_types = array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'text/plain',
  'text/markdown',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'audio/mpeg',
  'audio/wav',
  'audio/mp4',
  'audio/aac',
  'audio/ogg',
  'audio/flac',
  'audio/aiff',
  'audio/opus',
  'video/mp4',
  'video/quicktime',
  'video/x-m4v',
  'video/webm',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/svg+xml',
  'application/vnd.recordare.musicxml+xml',
  'application/xml',
  'application/vnd.recordare.musicxml',
  'audio/midi',
  'application/zip',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'application/octet-stream'
]
where id = 'classroom-materials';
