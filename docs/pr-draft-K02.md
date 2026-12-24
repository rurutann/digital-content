## 関連Issue

Closes #番号（K02のGitHub Issue番号に置き換える）

## 変更内容

- `room-photos` の非公開Storageバケットを作成するmigrationと、参加者向けのアップロード・読み取りポリシーを追加。
- `upload-photo` Edge Functionで認証、部屋の参加状態と期限、Storage上の画像形式・サイズを確認して、写真をDBに登録。
- 縮小画像の生成に失敗した場合は元画像で登録し、写真登録に失敗した場合は元画像と縮小画像を削除する。
- 形式・Storageパスなどを検査する関数と、その単体テストを追加。
- Storageの仕様を `docs/storage.md` に記録。
- Supabaseの本番プロジェクト `ichie` にmigrationと `upload-photo` を適用済み。

## 他の担当への影響

- Storageのバケット名は `room-photos`。写真のパスと上限は、既存のAPI・DB仕様に合わせている。
- T04のファイルは変更していない。T04が利用可能になる前に動かすため、K02 migration内に `k02_is_room_member` 関数を追加した。T04との統合方法はレビューで確認したい。
- A02の画面から実APIを呼ぶ接続と、画面上での投稿確認は別途必要。

## 懸念

- K02のIssueにある表示用署名URLの発行は、この変更では未対応。
- 追加したテストは入力検証の単体テストのみ。未認証・未参加・不正画像を含むEdge Functionの統合テストは未確認。
- Denoがこの環境にないため、`deno test tests/storage/validation_test.ts` は未実行。
- 本番プロジェクトにはすでにmigrationと関数を適用済み。PRレビューでmigration内容と本番反映を確認してください。

## レビュー前の確認

- [ ] マージ先が `main` になっている
- [x] マージ元が `issue/13` になっている
- [ ] 動作確認をした（本番への反映は済み。画面からの投稿・表示は未確認）
- [ ] `npm run lint` を実行し、エラーが発生していないことを確認した
- [ ] `npm test` を実行し、エラーが発生していないことを確認した
- [ ] 秘密鍵や実際の環境変数を含めていないことを確認した
