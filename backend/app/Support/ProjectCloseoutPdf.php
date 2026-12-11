<?php

namespace App\Support;

use App\Models\CompanyProfile;
use App\Models\Project;
use App\Models\ProjectChangeOrder;
use App\Models\ProjectPermit;
use App\Models\ProjectSignoff;
use App\Services\Appearance\AppearanceService;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Throwable;

/**
 * The project closeout package (legacy permit controls "closeout" download): the project and
 * customer, permits and inspections, approved change orders with the adjusted total, and sign-offs.
 * Built from escaped values only; dompdf may not load remote files or run PHP.
 */
class ProjectCloseoutPdf
{
    public static function filename(Project $project): string
    {
        $name = Str::slug('closeout '.$project->name, '-');

        return Str::limit($name !== '' ? $name : 'project-closeout', 80, '').'.pdf';
    }

    public static function render(Project $project): string
    {
        $cache = storage_path('framework/cache/dompdf');
        File::ensureDirectoryExists($cache);
        $pdf = new Dompdf(new Options([
            'isRemoteEnabled' => false, 'isPhpEnabled' => false, 'isJavascriptEnabled' => false, 'isHtml5ParserEnabled' => true,
            'defaultFont' => 'DejaVu Sans', 'fontCache' => $cache, 'tempDir' => $cache, 'chroot' => [$cache],
        ]));
        $pdf->setPaper('letter');
        $pdf->loadHtml(self::html($project), 'UTF-8');
        $pdf->render();

        return (string) $pdf->output();
    }

    public static function html(Project $project): string
    {
        try {
            $brand = app(AppearanceService::class)->published();
        } catch (Throwable) {
            $brand = AppearanceService::DEFAULTS;
        }
        $color = preg_match('/\A#[0-9a-fA-F]{6}\z/', (string) ($brand['primary_color'] ?? '')) ? $brand['primary_color'] : '#245ba0';
        $money = fn (int $cents): string => ($cents < 0 ? '−' : '').'$'.number_format(abs($cents) / 100, 2);
        $day = fn ($date): string => $date ? $date->format('M j, Y') : '—';
        $account = $project->customerAccount;
        $status = ['planning' => 'Planning', 'in_progress' => 'In progress', 'completed' => 'Completed'][$project->status] ?? $project->status;

        $permits = ProjectPermit::query()->where('project_id', $project->id)->orderBy('id')->get();
        $permitRows = $permits->map(fn (ProjectPermit $p): string => '<tr><td>'.e($p->permit_type).($p->jurisdiction ? '<div class="muted">'.e($p->jurisdiction).'</div>' : '').'</td><td>'.e($p->permit_number ?? '—').'</td>'
            .'<td>'.e(ProjectPermit::STAGES[$p->stage] ?? $p->stage).'</td><td>'.e($day($p->issued_on)).'</td><td>'.e($day($p->final_passed_on)).'</td></tr>')->implode('');
        $permitTable = $permits->isEmpty() ? '<p class="muted">No permits recorded.</p>'
            : '<table class="items"><thead><tr><th>Permit</th><th>Number</th><th>Stage</th><th>Issued</th><th>Final passed</th></tr></thead><tbody>'.$permitRows.'</tbody></table>';
        $gate = $project->permit_required
            ? '<p>'.(ProjectPermit::allowFinish($project) ? 'Every required permit has passed final inspection.' : '<strong>Open:</strong> not every permit has passed final inspection.').'</p>' : '';

        $orders = ProjectChangeOrder::query()->where('project_id', $project->id)->where('status', 'approved')->orderBy('number')->get();
        $orderRows = $orders->map(fn (ProjectChangeOrder $o): string => '<tr><td>'.e($o->label()).'</td><td>'.e($o->title).($o->description ? '<div class="muted">'.nl2br(e(Str::limit($o->description, 600))).'</div>' : '').'</td>'
            .'<td>'.e($o->approval_reference ?? '').'<div class="muted">'.e($day($o->approved_at)).'</div></td><td class="r">'.e($money($o->amount_cents)).'</td></tr>')->implode('');
        $orderTable = $orders->isEmpty() ? '<p class="muted">No approved change orders.</p>'
            : '<table class="items"><thead><tr><th>No.</th><th>Change</th><th>Approval</th><th class="r">Amount</th></tr></thead><tbody>'.$orderRows
                .'<tr class="grand"><td></td><td>Total of approved change orders</td><td></td><td class="r">'.e($money((int) $orders->sum('amount_cents'))).'</td></tr></tbody></table>';

        $signoffs = ProjectSignoff::query()->where('project_id', $project->id)->orderBy('id')->get();
        $signoffList = $signoffs->isEmpty() ? '<p class="muted">No sign-offs recorded.</p>'
            : '<table class="items"><thead><tr><th>Signed by</th><th>Role</th><th>Date</th><th>Notes</th></tr></thead><tbody>'.$signoffs->map(fn (ProjectSignoff $s): string => '<tr><td>'.e($s->signed_name).'</td><td>'
                .e($s->signer_role === 'customer' ? 'Customer' : 'Staff').'</td><td>'.e($day($s->created_at)).'</td><td>'.e(Str::limit((string) $s->notes, 300)).'</td></tr>')->implode('').'</tbody></table>';

        $address = filled($account?->service_address) ? nl2br(e($account->service_address)) : (filled($account?->billing_address) ? nl2br(e($account->billing_address)) : '');
        $from = SalesPdf::companyBlock(CompanyProfile::current(), (string) ($brand['brand_name'] ?? 'Smart Choice'));

        return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'.e('Closeout: '.$project->name).'</title><style>
@page { margin: 48px 48px 56px; }
body { font-family: "DejaVu Sans", sans-serif; font-size: 10.5px; color: #16243a; line-height: 1.45; }
.head { width: 100%; border-bottom: 3px solid '.$color.'; padding-bottom: 14px; margin-bottom: 18px; }
.head td { vertical-align: top; }
.brand { font-size: 20px; font-weight: bold; color: '.$color.'; }
.logo { max-height: 64px; max-width: 220px; margin-bottom: 6px; }
.company { font-size: 9.5px; color: #4a5568; margin-top: 4px; }
.kind { text-align: right; font-size: 20px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; }
.number { text-align: right; font-size: 11px; color: #4a5568; }
.label { font-size: 9px; text-transform: uppercase; letter-spacing: .6px; color: #4a5568; margin-bottom: 3px; }
h2 { font-size: 14px; margin: 0 0 4px; }
h3 { font-size: 11px; margin: 20px 0 6px; text-transform: uppercase; letter-spacing: .6px; color: #4a5568; }
.items { width: 100%; border-collapse: collapse; }
.items th { background: '.$color.'; color: #fff; text-align: left; padding: 6px 8px; font-size: 9.5px; }
.items td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
.items .r, .items th.r { text-align: right; white-space: nowrap; }
.items .grand td { font-weight: bold; border-top: 1px solid #16243a; }
.muted { color: #4a5568; font-size: 9px; margin-top: 2px; }
</style></head><body>
<table class="head"><tr><td>'.$from.'</td><td><div class="kind">Project closeout</div><div class="number">Prepared '.e(now('America/New_York')->format('M j, Y')).'</div></td></tr></table>
<h2>'.e($project->name).'</h2>
<p><span class="label">Customer</span><br><strong>'.e($account?->name ?? '').'</strong>'.($address !== '' ? '<br>'.$address : '').'</p>
<p><span class="label">Status</span><br>'.e($status).'</p>
<h3>Permits and inspections</h3>'.$gate.$permitTable.'
<h3>Approved change orders</h3>'.$orderTable.'
<h3>Sign-offs</h3>'.$signoffList.'
</body></html>';
    }
}
