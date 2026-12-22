import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {accounts,signIn,watchForCrashes} from './helpers';

// Made-up Twilio keys in the throwaway database: enough for the phone to show, never enough to call anyone.
const tinker=(code:string)=>execFileSync('php',['artisan','tinker',`--execute=${code}`],{cwd:path.resolve(__dirname,'../../backend'),env:process.env,stdio:'pipe'});
const connect=()=>tinker("App\\Models\\IntegrationCredential::query()->updateOrCreate(['provider'=>'twilio'],['values'=>['account_sid'=>'AC'.str_repeat('1',32),'auth_token'=>'e2e','from'=>'+15005550006']]);");
const disconnect=()=>tinker("App\\Models\\IntegrationCredential::query()->where('provider','twilio')->delete();");
test.afterEach(disconnect);

test('browser phone persists across staff navigation and is absent from the customer portal',async({page})=>{
  const crashes=watchForCrashes(page);
  await signIn(page,'staff',accounts.admin);
  await expect(page).toHaveURL(/\/admin$/);
  const phone=page.getByRole('complementary',{name:'Browser phone'});
  // Nothing floats over the page until calling from the browser is connected.
  await expect(phone).toHaveCount(0);
  connect();
  await page.reload();
  // Closed, it takes only a corner of the page.
  expect((await phone.boundingBox())!.width).toBeLessThan(200);
  await phone.getByRole('button',{name:'Browser phone',exact:true}).click();
  await expect(phone.getByRole('button',{name:'Enable browser phone'})).toBeVisible();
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
