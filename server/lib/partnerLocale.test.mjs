import assert from "node:assert/strict";
import test from "node:test";
import { createLocale, chineseLanguage, languageKey, readLanguage, messages } from "../../partner/locale.mjs";
import { partnerDocument } from "../../shared/partnerSpec.mjs";

test("the language choice works across visits and with private storage", () => {
  assert.equal(chineseLanguage("zh-CN"), "zh-CN");
  assert.equal(chineseLanguage("zh-Hant-TW"), "zh-TW");
  assert.equal(readLanguage({ getItem: (key) => (key === languageKey ? "en" : null) }, "zh-CN"), "en");
  assert.equal(readLanguage({ getItem: () => "bogus" }, "zh-TW"), "zh-TW");
  assert.equal(readLanguage(null, "zh-CN"), "zh-CN");
});
test("all messages have three variants and keep their variables", () => {
  for (const [key, variants] of Object.entries(messages)) {
    assert.equal(variants.length, 3, key);
    for (const v of variants) {
      assert.ok(v.trim(), key);
      assert.doesNotMatch(v, /undefined|null/, key);
      if (key !== "itemsTitle")
        assert.deepEqual(v.match(/\{\w+\}/g)?.sort(), variants[0].match(/\{\w+\}/g)?.sort(), key);
    }
  }
});
test("order data uses available alternatives and stays filtered in both languages", () => {
  const { items, commercialRequirements } = partnerDocument({
    project: { clientName: "Hidden Buyer" },
    items: [
      {
        nameCn: "橡木茶几",
        nameEn: "Oak table",
        materialCn: "白橡木",
        finishColorEn: "Natural",
        supplierNotesEn: "Hidden Buyer www.example.org"
      },
      { nameCn: "样品" }
    ],
    commercialRequirements: [{ labelEn: "Packing", value: "单独包装", valueEn: "Box by Hidden Buyer" }]
  });
  const en = createLocale("en"),
    cn = createLocale("zh-CN");
  assert.equal(en.field(items[0], "material"), "白橡木");
  assert.equal(en.field(items[0], "finishColor"), "Natural");
  assert.doesNotMatch(JSON.stringify([items, commercialRequirements]), /Hidden Buyer|example\.org/);
  assert.equal(en.orderTitle({ items }), "Oak table + 1 more");
  assert.equal(cn.orderTitle({ items }), "橡木茶几 等 2 项");
  assert.equal(en.money({ currency: "USD", quote: { amount: 10680 } }), "USD 10,680.00");
  assert.equal(en.count(1, "day"), "1 day");
  assert.equal(en.count(32, "day"), "32 days");
  assert.equal(en.status({ production: {} }), "Production");
  assert.equal(en.status({ quote: {} }), "Quote sent");
  assert.equal(en.status({ closed: true }), "Closed");
});
test("localized upload feedback respects the selected line and evidence", () => {
  const en = createLocale("en");
  assert.equal(en.error("请填写第 12 项的有效单价。"), "Enter a valid unit price for item 12.");
  assert.match(en.error("公司名称或密码不正确，请核对登录资料。"), /password/);
  assert.equal(en.error("sensitive internal information"), en.t("failure"));
  assert.equal(en.evidence("桌架组装全景"), "Assembled table frame");
  assert.equal(createLocale("zh-TW").evidence("Dated frame photos"), "附日期的框架照片");
  assert.equal(en.evidence("Custom detail"), "Custom detail");
});
