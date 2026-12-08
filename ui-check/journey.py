"""
Real-browser check of the whole stack (Firefox + built frontend + real backend + real MongoDB).
Walks the journeys a visitor, buyer, seller and admin would take and saves screenshots.
Usage: python3 journey.py <shots_dir> <backend_log>
"""
import os, re, sys, time, base64, traceback
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait, Select
from selenium.webdriver.support import expected_conditions as EC

SHOTS, LOG = sys.argv[1], sys.argv[2]
BASE = os.environ.get("UI_BASE", "http://localhost:3000")
os.makedirs(SHOTS, exist_ok=True)
PNG = os.path.join(SHOTS, "avatar.png")
open(PNG, "wb").write(base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="))
# a bigger, coloured image so product cards look real
try:
    import struct, zlib
    def png(w, h, rgb):
        raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
        def ch(t, d): c = struct.pack(">I", len(d)) + t + d; return c + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
        return b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b"")
    PRODUCT_IMG = os.path.join(SHOTS, "product.png"); open(PRODUCT_IMG, "wb").write(png(400, 300, (51, 33, 200)))
except Exception:
    PRODUCT_IMG = PNG

results, step_no = [], 0
def make_driver(w=1366, h=900):
    o = Options(); o.add_argument("-headless")
    o.binary_location = os.environ.get("FIREFOX_BIN", "/tmp/conda/ffenv/bin/firefox")
    d = webdriver.Firefox(options=o, service=Service(os.environ.get("GECKODRIVER", "/tmp/conda/ffenv/bin/geckodriver")))
    d.set_window_size(w, h); d.set_page_load_timeout(40); return d

def shot(d, name):
    global step_no; step_no += 1
    d.save_full_page_screenshot(os.path.join(SHOTS, f"{step_no:02d}-{name}.png"))

def wait(d, cond, t=15): return WebDriverWait(d, t).until(cond)
def css(d, sel, t=15): return wait(d, EC.presence_of_element_located((By.CSS_SELECTOR, sel)), t)
def xp(d, x, t=15): return wait(d, EC.presence_of_element_located((By.XPATH, x)), t)
def click(d, el): d.execute_script("arguments[0].scrollIntoView({block:'center'})", el); time.sleep(0.2); el.click()
def text_present(d, s, t=15): wait(d, lambda x: s.lower() in x.find_element(By.TAG_NAME, "body").text.lower(), t)
def set_val(el, v): el.clear(); el.send_keys(str(v))

def step(name):
    def deco(fn):
        def run(*a, **k):
            try:
                fn(*a, **k); results.append((name, True, "")); print(f"  PASS  {name}")
            except Exception as e:
                results.append((name, False, f"{type(e).__name__}: {str(e)[:200]}")); print(f"  FAIL  {name}  -> {type(e).__name__}: {str(e)[:200]}")
                a[0] and a[0].save_full_page_screenshot(os.path.join(SHOTS, f"FAIL-{re.sub(r'[^a-z0-9]+','-',name.lower())}.png"))
        return run
    return deco

def activation_link(kind):
    for _ in range(40):
        txt = open(LOG, errors="ignore").read()
        m = re.findall(r"http://localhost:3000/(seller/)?activation/([a-f0-9]{64})", txt)
        m = [x for x in m if bool(x[0]) == (kind == "seller")]
        if m: return f"{BASE}/{'seller/' if kind=='seller' else ''}activation/{m[-1][1]}"
        time.sleep(0.5)
    raise RuntimeError("no activation mail in backend log")

stamp = str(int(time.time()))[-6:]
BUYER = dict(name="Aisha Khan", email=f"aisha{stamp}@test.com", pw="Passw0rd!x")
SELLER = dict(name=f"Lahore Gadgets {stamp}", email=f"seller{stamp}@test.com", pw="Passw0rd!x")
ADMIN = dict(email=os.environ.get("ADMIN_EMAIL", "admin@test.com"), pw=os.environ.get("ADMIN_PASSWORD", "Adm1nPass!x"))

# ------------------------------------------------------------------ visitor
@step("home page renders header, hero and footer")
def t_home(d):
    d.get(BASE); css(d, "header, nav, .w-full"); time.sleep(1.5)
    body = d.find_element(By.TAG_NAME, "body").text
    assert len(body) > 200, "home page nearly empty"
    shot(d, "home-desktop")

@step("home page shows brand, hero copy, categories, seller CTA, footer - and no tutorial leftovers")
def t_brand(d):
    d.get(BASE); time.sleep(1.5); body = d.find_element(By.TAG_NAME, "body").text
    for must in ("ShopHub", "Shop now", "Become a seller", "Have something to sell", "Computers and Laptops", "Many Sellers, One Cart", "Chat with Sellers"):
        assert must.lower() in body.lower(), f"missing on home page: {must}"
    for banned in ("Becodemy", "Lorem ipsum", "suceessfully", "beatiful", "Accesories", "Free Shipping", "Save up to 25%"):
        assert banned.lower() not in body.lower(), f"tutorial leftover on home page: {banned}"
    broken = d.execute_script("return Array.from(document.images).filter(i => i.complete && i.naturalWidth === 0).map(i => i.src.slice(0,80))")
    assert not broken, f"broken images: {broken}"
    shot(d, "home-polished")

@step("unknown URL shows the 404 page (not a blank screen)")
def t_404(d):
    d.get(BASE + "/this/page/does-not-exist"); text_present(d, "can't find that page"); shot(d, "404")

@step("protected pages redirect an anonymous visitor to /login")
def t_guard(d):
    for path in ("/profile", "/checkout", "/dashboard", "/admin/dashboard"):
        d.get(BASE + path); wait(d, lambda x: "/login" in x.current_url or "/shop-login" in x.current_url, 10)

# ------------------------------------------------------------------ buyer signup
@step("buyer signs up through the form and activates via the e-mailed link")
def t_signup(d):
    d.get(BASE + "/sign-up"); css(d, "input[name=email]")
    set_val(css(d, "input[name=text]"), BUYER["name"]); set_val(css(d, "input[name=email]"), BUYER["email"])
    set_val(css(d, "input[name=password]"), BUYER["pw"]); css(d, "#file-input").send_keys(PNG)
    time.sleep(0.8); shot(d, "signup-filled")
    click(d, css(d, "button[type=submit]")); text_present(d, "check your email", 15)
    d.get(activation_link("buyer")); wait(d, lambda x: "/activation" not in x.current_url, 20); time.sleep(1.5)
    shot(d, "after-activation")

@step("weak password is rejected with a readable message")
def t_weak(d):
    d2 = make_driver()
    try:
        d2.get(BASE + "/sign-up"); css(d2, "input[name=email]")
        set_val(css(d2, "input[name=text]"), "Weak"); set_val(css(d2, "input[name=email]"), f"weak{stamp}@test.com")
        set_val(css(d2, "input[name=password]"), "short"); css(d2, "#file-input").send_keys(PNG); time.sleep(0.5)
        click(d2, css(d2, "button[type=submit]")); text_present(d2, "at least 8", 10); shot(d2, "signup-weak-password")
    finally: d2.quit()

@step("buyer can log out and back in; wrong password shows an error")
def t_login(d):
    d.get(BASE + "/profile"); time.sleep(1.5); assert "/profile" in d.current_url
    d.delete_all_cookies(); d.get(BASE + "/login"); css(d, "input[name=email]")
    set_val(css(d, "input[name=email]"), BUYER["email"]); set_val(css(d, "input[name=password]"), "WrongPass999")
    click(d, css(d, "button[type=submit]")); text_present(d, "invalid email or password", 10); shot(d, "login-wrong-password")
    set_val(css(d, "input[name=password]"), BUYER["pw"]); click(d, css(d, "button[type=submit]"))
    wait(d, lambda x: "/login" not in x.current_url, 15)

# ------------------------------------------------------------------ seller
@step("seller registers a shop through the form and activates")
def t_shop(d):
    d.get(BASE + "/shop-create"); css(d, "input[name=email]")
    set_val(css(d, "input[name=name]"), SELLER["name"]); set_val(css(d, "input[name=phone-number]"), "3001234567")
    set_val(css(d, "input[name=email]"), SELLER["email"]); set_val(css(d, "input[name=address]"), "12 Mall Road, Lahore")
    set_val(css(d, "input[name=zipcode]"), "54000"); set_val(css(d, "input[name=password]"), SELLER["pw"])
    css(d, "#file-input").send_keys(PNG); time.sleep(0.8); shot(d, "shop-create-filled")
    click(d, css(d, "button[type=submit]")); text_present(d, "check your email", 15)
    d.get(activation_link("seller")); wait(d, lambda x: "/dashboard" in x.current_url or "/shop/" in x.current_url, 25); time.sleep(2)
    shot(d, "seller-dashboard")

@step("seller creates a product through the form (image upload included)")
def t_product(d, name="Alpha Wireless Headphones", price=100, stock=7, cat_index=2):
    d.get(BASE + "/dashboard-create-product"); css(d, "input[name=name]")
    set_val(css(d, "input[name=name]"), name); set_val(css(d, "textarea[name=description]"), "Premium noise-cancelling wireless headphones with 30-hour battery life.")
    sel = Select(css(d, "select")); sel.select_by_index(cat_index)
    set_val(css(d, "input[name=tags]"), "audio,headphones")
    nums = d.find_elements(By.CSS_SELECTOR, "input[type=number]")
    set_val(nums[0], price + 20); set_val(nums[1], price); set_val(nums[2], stock)
    css(d, "#upload").send_keys(PRODUCT_IMG); time.sleep(1.0); shot(d, "create-product-filled")
    click(d, css(d, "input[type=submit]")); wait(d, lambda x: "/dashboard-create-product" not in x.current_url, 20)  # page reloads after success

@step("product appears in the seller's product table")
def t_prod_list(d):
    d.get(BASE + "/dashboard-products"); text_present(d, "Alpha Wireless Headphones", 15); time.sleep(1); shot(d, "seller-products")

@step("seller creates a coupon through the form")
def t_coupon(d):
    d.get(BASE + "/dashboard-coupouns"); time.sleep(1.5)
    btn = xp(d, "//*[contains(text(),'Create Coupon Code')]"); click(d, btn); time.sleep(0.8)
    set_val(css(d, "input[name=name]"), "WELCOME10")
    set_val(css(d, "input[name=value]"), "10")
    shot(d, "coupon-modal")
    click(d, css(d, "input[type=submit]")); time.sleep(2.5)
    d.get(BASE + "/dashboard-coupouns"); text_present(d, "WELCOME10", 10); shot(d, "seller-coupons")

# ------------------------------------------------------------------ buyer shopping
@step("buyer sees the product on /products and opens its detail page")
def t_browse(d):
    d.get(BASE + "/products"); text_present(d, "Alpha Wireless Headphones", 15); time.sleep(1); shot(d, "products-desktop")
    click(d, xp(d, "//*[contains(text(),'Alpha Wireless Headphones')]/ancestor::a[1] | //a[.//*[contains(text(),'Alpha Wireless Headphones')]]"))
    wait(d, lambda x: "/product/" in x.current_url, 10); text_present(d, "Add to cart", 10); time.sleep(1); shot(d, "product-detail")

@step("add to cart, open the cart drawer, proceed to checkout")
def t_cart(d):
    click(d, xp(d, "//*[contains(text(),'Add to cart')]")); text_present(d, "Item added to cart", 8)
    # cart icon in header opens the drawer
    icons = d.find_elements(By.CSS_SELECTOR, "header svg, .w-full svg")
    d.get(BASE + "/products"); time.sleep(1)
    opened = False
    visible = [e for e in d.find_elements(By.CSS_SELECTOR, "div.relative.cursor-pointer") if e.is_displayed()]
    click(d, visible[1]); text_present(d, "Checkout Now", 6); opened = True  # [0]=wishlist, [1]=cart
    assert opened, "could not open the cart drawer from the header"
    shot(d, "cart-drawer")
    click(d, xp(d, "//*[contains(text(),'Checkout Now')]")); wait(d, lambda x: "/checkout" in x.current_url, 10)

@step("checkout: fill shipping, apply no coupon, go to payment")
def t_checkout(d):
    time.sleep(1.5)
    set_val(xp(d, "//label[contains(text(),'Zip Code')]/following-sibling::input"), "54000")
    Select(xp(d, "//label[contains(text(),'Country')]/following-sibling::select")).select_by_value("PK"); time.sleep(0.6)
    Select(xp(d, "//label[contains(text(),'City')]/following-sibling::select")).select_by_index(1)
    set_val(xp(d, "//label[contains(text(),'Address1')]/following-sibling::input"), "5 Garden Town")
    set_val(xp(d, "//label[contains(text(),'Address2')]/following-sibling::input"), "Block B")
    shot(d, "checkout")
    click(d, xp(d, "//*[contains(text(),'Go to Payment')]")); wait(d, lambda x: "/payment" in x.current_url, 10)

@step("payment page loads; Cash on Delivery places the order")
def t_pay(d):
    time.sleep(2); shot(d, "payment")
    click(d, xp(d, "//*[contains(text(),'Cash on Delivery')]")); time.sleep(0.5)
    click(d, css(d, "input[type=submit][value=Confirm]"))
    wait(d, lambda x: "/order/success" in x.current_url, 15); time.sleep(1.5); shot(d, "order-success")

@step("buyer sees the order in their profile")
def t_orders(d):
    d.get(BASE + "/profile"); time.sleep(1.5)
    click(d, xp(d, "//*[contains(text(),'Orders') and not(contains(text(),'Track')) and not(contains(text(),'Refund'))][1]"))
    text_present(d, "Processing", 10); shot(d, "buyer-orders")

@step("seller sees the incoming order and opens it")
def t_seller_orders(d):
    d.get(BASE + "/dashboard-orders"); text_present(d, "Processing", 15); time.sleep(1); shot(d, "seller-orders")
    rows = d.find_elements(By.CSS_SELECTOR, "a[href*='/order/']")
    assert rows, "no order link in seller table"
    click(d, rows[0]); text_present(d, "Order Status", 10); time.sleep(1); shot(d, "seller-order-detail")

@step("seller marks the order Delivered from the UI; balance appears in withdraw page")
def t_deliver(d):
    sel = Select(css(d, "select")); opts = [o.text for o in sel.options]
    sel.select_by_visible_text("Delivered") if "Delivered" in opts else sel.select_by_index(len(opts) - 1)
    click(d, xp(d, "//*[contains(text(),'Update Status')]")); text_present(d, "Order updated", 10)
    d.get(BASE + "/dashboard-withdraw-money"); time.sleep(1.5); text_present(d, "Available Balance", 10); shot(d, "seller-withdraw")

# ------------------------------------------------------------------ admin
@step("admin logs in and sees dashboard, users, sellers, orders, products")
def t_admin(d):
    d.delete_all_cookies(); d.get(BASE + "/login"); css(d, "input[name=email]")
    set_val(css(d, "input[name=email]"), ADMIN["email"]); set_val(css(d, "input[name=password]"), ADMIN["pw"])
    click(d, css(d, "button[type=submit]")); wait(d, lambda x: "/login" not in x.current_url, 15)
    d.get(BASE + "/admin/dashboard"); time.sleep(2); text_present(d, "Dashboard", 10); shot(d, "admin-dashboard")
    for path, shotname in (("/admin-users", "admin-users"), ("/admin-sellers", "admin-sellers"), ("/admin-orders", "admin-orders"), ("/admin-products", "admin-products")):
        d.get(BASE + path); time.sleep(1.8); assert path in d.current_url; shot(d, shotname)

@step("a buyer cannot open the admin dashboard")
def t_admin_block(d):
    d.delete_all_cookies(); d.get(BASE + "/login"); css(d, "input[name=email]")
    set_val(css(d, "input[name=email]"), BUYER["email"]); set_val(css(d, "input[name=password]"), BUYER["pw"])
    click(d, css(d, "button[type=submit]")); wait(d, lambda x: "/login" not in x.current_url, 15)
    d.get(BASE + "/admin/dashboard"); time.sleep(1.5); assert "/admin" not in d.current_url

# ------------------------------------------------------------------ responsive
@step("mobile layout (390px): home, products, product, login have no horizontal scroll")
def t_mobile(d):
    d.set_window_size(390, 844)
    for path, name in (("/", "mobile-home"), ("/products", "mobile-products"), ("/login", "mobile-login"), ("/sign-up", "mobile-signup")):
        d.get(BASE + path); time.sleep(1.8)
        sw = d.execute_script("return document.documentElement.scrollWidth"); cw = d.execute_script("return document.documentElement.clientWidth")
        shot(d, name); assert sw <= cw + 2, f"{path}: horizontal overflow ({sw}px > {cw}px)"

# ------------------------------------------------------------------ run
if __name__ == "__main__":
    d = make_driver()
    try:
        t_home(d); t_brand(d); t_404(d); t_guard(d)
        t_signup(d); t_weak(d); t_login(d)
        d_seller = make_driver()
        try:
            t_shop(d_seller); t_product(d_seller); t_prod_list(d_seller); t_coupon(d_seller)
            t_browse(d); t_cart(d); t_checkout(d); t_pay(d); t_orders(d)
            t_seller_orders(d_seller); t_deliver(d_seller)
        finally: d_seller.quit()
        t_admin(d); t_admin_block(d); t_mobile(d)
    finally:
        d.quit()
    ok = sum(1 for r in results if r[1]); print(f"\nUI journey: {ok}/{len(results)} steps passed")
    for n, p, m in results:
        if not p: print("  FAILED:", n, "-", m)
    sys.exit(0 if ok == len(results) else 1)
