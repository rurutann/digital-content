
## K02 Storage implementation

- Bucket: `room-photos` (private).
- Accepted upload types: JPEG and PNG only; the bucket and Edge Function enforce a 20,000,000-byte maximum.
- Original object path: `{room_id}/{photo_id}.jpg` or `{room_id}/{photo_id}.png`.
- Thumbnail path: `{room_id}/{photo_id}_thumb.jpg`; the longest edge is at most 320 pixels.
- Browser clients upload directly with `supabase-js`. Storage policies permit authenticated room members to upload and read objects in their room.
- `upload-photo` validates the bearer token, room membership, expiry, object path, actual image signature, and file size before inserting the photo row.
- Thumbnail generation or upload failure does not fail registration; `thumbnail_path` is null and clients use the original image.
- If photo-row insertion fails, the function removes the original and any uploaded thumbnail. A retry uses the same `photo_id`, uploads the original again, then calls `upload-photo` again.
- K02 contains its own `k02_is_room_member` SQL helper so the Storage policies work before T04 lands. T04 may replace/consolidate this check later.
- The migration depends on the base `rooms` and `room_members` tables. Apply it after the base schema migration.
