import { bahtText } from '@/lib/baht-text'
import styles from './JobSheet.module.css'

const SYMPTOM_CHOICES = ['ระบบเครื่องยนต์', 'ระบบส่งกำลัง', 'ระบบช่วงล่าง', 'ระบบปรับอากาศ', 'ระบบเบรค']

export interface JobSheetData {
  jobNo: string
  date: string
  time: string
  customerName: string
  phone: string
  licensePlate: string
  odometer: number
  symptoms: string[]
  notes: string | null
  cause: string
  totalPrice: number
  status: string
  createdAt: string
  shop: { name: string; refCode: string }
  member: { name: string; memberCode: string | null } | null
  vehicle: { brand: string | null; model: string | null; year: number | null; color: string | null; vin: string | null } | null
  assignedUser: { name: string } | null
  creator: { name: string } | null
  jobParts: { id: string; quantity: number; stockItem: { name: string; unit: string } }[]
}

const TH_DATE = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })
const TH_DATETIME = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

function thaiDate(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00`)
  return Number.isNaN(d.getTime()) ? ymd : TH_DATE.format(d)
}

function money(value: number): string {
  return value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function quantity(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toLocaleString('th-TH', { maximumFractionDigits: 2 })
}

/**
 * The job sheet as a document: what prints, and what the receipt page shows as
 * a paper preview. Plain markup with its own stylesheet so it looks the same
 * in either theme and needs nothing from antd at print time.
 */
export default function JobSheet({ job }: { job: JobSheetData }) {
  const vehicleLine = [job.vehicle?.brand, job.vehicle?.model, job.vehicle?.year ? `ปี ${job.vehicle.year}` : null, job.vehicle?.color]
    .filter(Boolean).join(' ')
  // Free-text symptoms that are not one of the standard choices still print.
  const extraSymptoms = job.symptoms.filter(s => !SYMPTOM_CHOICES.includes(s))

  return (
    <article className={styles.sheet} aria-label={`ใบงาน ${job.jobNo}`}>
      <header className={styles.head}>
        <div className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element -- print: no layout shift, no optimisation needed */}
          <img src="/icon-192.png" alt="" width={48} height={48} />
          <div>
            <div className={styles.shopName}>{job.shop.name}</div>
            <div className={styles.shopMeta}>รหัสร้าน {job.shop.refCode}</div>
          </div>
        </div>
        <div className={styles.docTitle}>
          <h1>ใบงานซ่อม</h1>
          <div className={styles.docNo}>เลขที่ {job.jobNo}</div>
          <div className={styles.docMeta}>วันที่รับรถ {thaiDate(job.date)} เวลา {job.time} น.</div>
        </div>
      </header>

      <div className={styles.grid2}>
        <section className={styles.section}>
          <div className={styles.sectionTitle}>ลูกค้า</div>
          <dl className={styles.rows}>
            <dt>ชื่อ-นามสกุล</dt><dd>{job.customerName || '—'}</dd>
            <dt>โทรศัพท์</dt><dd>{job.phone || '—'}</dd>
            {job.member && (
              <><dt>สมาชิก</dt><dd>{job.member.name}{job.member.memberCode ? ` (${job.member.memberCode})` : ''}</dd></>
            )}
          </dl>
        </section>
        <section className={styles.section}>
          <div className={styles.sectionTitle}>รถ</div>
          <dl className={styles.rows}>
            <dt>ทะเบียน</dt><dd>{job.licensePlate || '—'}</dd>
            {vehicleLine && <><dt>ยี่ห้อ / รุ่น</dt><dd>{vehicleLine}</dd></>}
            {job.vehicle?.vin && <><dt>เลขตัวถัง</dt><dd>{job.vehicle.vin}</dd></>}
            <dt>เลขไมล์</dt><dd>{job.odometer.toLocaleString('th-TH')} กม.</dd>
          </dl>
        </section>
      </div>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>อาการที่ลูกค้าแจ้ง</div>
        <div className={styles.checks}>
          {SYMPTOM_CHOICES.map(choice => (
            <span key={choice} className={job.symptoms.includes(choice) ? styles.checked : styles.check}>{choice}</span>
          ))}
          {extraSymptoms.map(s => <span key={s} className={styles.checked}>{s}</span>)}
        </div>
        {job.notes && <div className={styles.text} style={{ marginTop: 6 }}>{job.notes}</div>}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>ผลการตรวจ / รายการซ่อม</div>
        <div className={styles.text}>{job.cause || '—'}</div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>อะไหล่ที่ใช้</div>
        {job.jobParts.length === 0 ? (
          <div className={styles.text} style={{ color: '#6b7280' }}>ไม่มีรายการอะไหล่</div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.center} style={{ width: 36 }}>#</th>
                <th>รายการ</th>
                <th className={styles.num} style={{ width: 90 }}>จำนวน</th>
                <th style={{ width: 80 }}>หน่วย</th>
              </tr>
            </thead>
            <tbody>
              {job.jobParts.map((part, i) => (
                <tr key={part.id}>
                  <td className={styles.center}>{i + 1}</td>
                  <td>{part.stockItem.name}</td>
                  <td className={styles.num}>{quantity(part.quantity)}</td>
                  <td>{part.stockItem.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className={styles.totals}>
        <dl className={styles.statusLine}>
          <dt>สถานะ</dt><dd>{job.status}</dd>
          <dt>ช่างผู้รับงาน</dt><dd>{job.assignedUser?.name ?? '—'}</dd>
          <dt>ผู้ออกใบงาน</dt><dd>{job.creator?.name ?? '—'}</dd>
        </dl>
        <div className={styles.total}>
          <div className={styles.totalLabel}>ราคาสุทธิ</div>
          <div className={styles.totalValue}>฿ {money(job.totalPrice)}</div>
          <div className={styles.totalWords}>({bahtText(job.totalPrice)})</div>
        </div>
      </div>

      <div className={styles.signatures}>
        <div className={styles.signature}>
          <div className={styles.signLine} />
          <div className={styles.signLabel}>ช่างผู้รับงาน</div>
          <div className={styles.signDate}>วันที่ ______ / ______ / ________</div>
        </div>
        <div className={styles.signature}>
          <div className={styles.signLine} />
          <div className={styles.signLabel}>ลูกค้า / ผู้รับรถ</div>
          <div className={styles.signDate}>วันที่ ______ / ______ / ________</div>
        </div>
      </div>

      <footer className={styles.foot}>
        <span>บันทึกในระบบเมื่อ {TH_DATETIME.format(new Date(job.createdAt))} น.</span>
        <span>เอกสารออกจากระบบ ddreport · ใบงานเลขที่ {job.jobNo}</span>
      </footer>
    </article>
  )
}
