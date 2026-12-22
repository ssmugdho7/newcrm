import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {accounts,signIn,watchForCrashes} from './helpers';

// Made-up Twilio keys in the throwaway database: enough for the phone to show, never enough to call anyone.
const tinker=(code:string)=>execFileSync('php',['artisan','tinker',`--execute=${code}`],{cwd:path.resolve(__dirname,'../../backend'),env:process.env,stdio:'pipe'});
const connect=()=>tinker("App\\Models\\IntegrationCredential::query()->updateOrCreate(['provider'=>'twilio'],['values'=>['account_sid'=>'AC'.str_repeat('1',32),'auth_token'=>'e2e','from'=>'+15005550006']]);");
const disconnect=()=>tinker("App\\Models\\IntegrationCredential::query()->where('provider','twilio')->delete();");
const directLine=(value:string)=>tinker(`App\\Models\\User::query()->where('email','${accounts.staff}')->update(['direct_number'=>${value}]);`);
test.afterEach(()=>{disconnect();directLine('null');});

test('browser phone persists across staff navigation and is absent from the customer portal',async({page})=>{
  const crashes=watchForCrashes(page);
  await signIn(page,'staff',accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const phone=page.getByRole('complementary',{name:'Browser phone'});
  // Nothing floats over the page until calling from the browser is connected.
  await expect(phone).toHaveCount(0);
  connect();
  directLine("'+15005550001'");
  await page.reload();
  // Closed, it takes only a corner of the page.
  expect((await phone.boundingBox())!.width).toBeLessThan(200);
  await phone.getByRole('button',{name:'Browser phone',exact:true}).click();
  await expect(phone.getByRole('button',{name:'Enable browser phone'})).toBeVisible();
  // Teammates with a direct line are one press away, and the panel fits a phone screen.
  const teammate=phone.getByRole('button',{name:/^Call .+ at \(500\) 555-0001$/});
  await expect(teammate).toBeVisible();
  await page.setViewportSize({width:375,height:760});
  const box=(await phone.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x+box.width).toBeLessThanOrEqual(375);
  expect((await teammate.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({width:1280,height:720});
  await page.getByRole('navigation',{name:'Staff navigation'}).getByRole('link',{name:'Customers',exact:true}).click();
  await expect(page).toHaveURL(/\/admin\/customers$/);
  await expect(phone.getByRole('button',{name:'Enable browser phone'})).toBeVisible();
  const staff=await page.request.get('/admin/phone');
  expect(staff.headers()['permissions-policy']).toContain('microphone=(self)');
  expect(staff.headers()['content-security-policy']).toContain('wss://*.twilio.com');
  const portal=await page.request.get('/sign-in');
  expect(portal.headers()['permissions-policy']).toContain('microphone=()');
  await crashes.assertHealthy();
  await signIn(page,'customer',accounts.customer);
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole('complementary',{name:'Browser phone'})).toHaveCount(0);
});
