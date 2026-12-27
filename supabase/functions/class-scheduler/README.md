# ຄູ່ມື deploy Class Agent ເທິງ Supabase

## ໂຄງສ້າງ

Supabase Cron ເອີ້ນ class-scheduler ທຸກ 5 ນາທີ. Function ອ່ານ class_schedule, class_overrides ແລະ class_notes ຕາມເວລາ Asia/Vientiane. ລາຍງານລວມຄາບຮຽນ, ການຍ້າຍ, ການຍົກເລີກ, ການບ້ານ ແລະ ໝາຍເຫດ. ຖ້າລາຍງານຄືເກົ່າຈະຂ້າມ. ຖ້າປ່ຽນຈະເພີ່ມລາຍການອັບເດດໃນ Inbox. ຜົນການລັນຖືກ append ໃສ່ແທັບທຳອິດຂອງ Google Sheet.

ຜູ້ໃຊ້ຕັ້ງເວລາແຈ້ງເຕືອນປະຈຳມື້ໃນໜ້າຕາຕະລາງຮຽນ ໂດຍໃຊ້ເວລາ 24 ຊົ່ວໂມງ (ເລີ່ມ 06:00, ເຂດເວລາ Asia/Vientiane). Cron ກວດທຸກ 5 ນາທີ, ສະນັ້ນແຈ້ງອາດຊ້າຈາກເວລາທີ່ຕັ້ງບໍ່ເກີນປະມານ 5 ນາທີ. ຈະສົ່ງສູ່ອຸປະກອນທີ່ມີ push subscription ເມື່ອມື້ນັ້ນມີຄາບຮຽນ; ມີບັນທຶກການສົ່ງຕໍ່ຄົນຕໍ່ມື້ເພື່ອກັນສົ່ງຊ້ຳ.

## ຂັ້ນຕອນ

1. ເລືອກ Supabase project ທີ່ຖືກຕ້ອງ. ຮັນ SQL ໃນ supabase/migrations/20261227100000_class_schedule_delivery.sql ຜ່ານ SQL Editor ຫຼື ໃຊ້ migration ຕາມຂະບວນການຂອງ project. ຟັງຊັນ SQL ຈັດລຳດັບການກວດແລະຂຽນ Inbox ຕໍ່ຄົນຕໍ່ມື້.
2. ໃນ Edge Functions → Secrets ຕັ້ງ GOOGLE_SERVICE_ACCOUNT_KEY ເປັນ JSON ຂອງ service account ແລະ LOG_SHEET_ID ເປັນ ID ຂອງ spreadsheet. ໃຫ້ service account ມີສິດຂຽນໃນ Sheet. SUPABASE_URL ແລະ SUPABASE_SERVICE_ROLE_KEY ມາຈາກ hosted runtime.
3. ຕັ້ງ CLASS_SCHEDULER_MODE ເປັນ preview ແລ້ວ deploy ດ້ວຍຄຳສັ່ງລຸ່ມ. preview ອ່ານຂໍ້ມູນແລະບັນທຶກຜົນ ໂດຍບໍ່ສົ່ງ Inbox. ຈຳນວນ sent ໃນ preview ແມ່ນຈຳນວນທີ່ຈະສົ່ງ.
```powershell
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy class-scheduler
```
4. ເປີດ Cron ແລະ pg_net ໃນ Database → Extensions. ກະກຽມ Vault entries class_project_url ແລະ class_service_role_jwt ຕາມ project ສຳລັບການເອີ້ນ function. ຮັນ supabase/cron/class-scheduler.sql ໃນ SQL Editor ເທື່ອດຽວ. ຈະໄດ້ job class-scheduler-five-minutes ຮອບ */5 * * * *. ຢ່າເພີ່ມ job ຊື່ອື່ນສຳລັບ function ດຽວກັນ.
5. ກວດ Integrations → Cron → Runs ແລະ Edge Functions → Logs ພ້ອມ Google Sheet. ການສຳເລັດຂອງ Cron ຢ່າງດຽວສະແດງພຽງການສົ່ງ HTTP. ກວດຜົນ function ແລະ Sheet ທີ່ມີ mode preview ແລະ failed 0 ດ້ວຍ. ທົດສອບ live ໃນ project ທົດສອບ ໃຫ້ເຫັນການສົ່ງ, ຂ້າມຮອບຊ້ຳ ແລະ ອັບເດດເມື່ອປ່ຽນຕາຕະລາງ.
6. ຫຼັງຢືນຢັນຜົນ Supabase ແລ້ວ ໃຫ້ປິດສະເພາະ workflow Class Agent ໃນ GitHub Actions ແລະລໍຖ້າຮອບເກົ່າທີ່ຍັງລັນໃຫ້ຈົບ. ຈາກນັ້ນປ່ຽນ CLASS_SCHEDULER_MODE ເປັນ live. ກວດ Inbox ແລະ Sheet ອີກສອງຮອບ. ຫ້າມເປີດສອງຕົວສົ່ງພ້ອມກັນ.
7. ຖ້າຕ້ອງກັບຄືນ ໃຫ້ປ່ຽນ mode ເປັນ preview ແລະກວດວ່າຮອບ live ຈົບແລ້ວ ກ່ອນເປີດ Class Agent ໃນ GitHub ຄືນ.

class-chat, Office Web ແລະ Stock Agent ໃຊ້ຕາມເດີມ. ການສົ່ງ Inbox ແລະ Sheets ແມ່ນຄົນລະລະບົບ. ຖ້າ Sheets ລົ້ມເຫຼວ ຮອບຕໍ່ໄປຈະກວດ Inbox ກ່ອນສົ່ງອີກ.
