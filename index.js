const fs = require('fs');
const path = require('path');
const { createObjectCsvWriter } = require('csv-writer');
const PDFParser = require('pdf2json');

function extractText(pdfData) {
  let fullText = '';
  if (pdfData.Pages) {
    pdfData.Pages.forEach(page => {
      if (page.Texts) {
        page.Texts.forEach(text => {
          try {
            fullText += decodeURIComponent(text.R[0].T) + ' ';
          } catch (e) {
            fullText += text.R[0].T + ' ';
          }
        });
      }
    });
  }
  return fullText;
}

function parseInvoice(text) {
  let invoiceNo = '';
  const invoiceNoPatterns = [
    /发票号码\s*[:：][^d]*?(\d{18,})/,
    /发票号码\s*[:：\s]*(\d+)/,
  ];
  for (const pattern of invoiceNoPatterns) {
    const match = text.match(pattern);
    if (match) {
      invoiceNo = match[1];
      break;
    }
  }

  // 价税合计 - 提取所有金额（支持 ¥数字 和 数字¥ 两种格式），取最大值
  const allAmounts = [
    ...(text.match(/[¥￥]\s*([\d,]+\.\d{2})/g) || []),
    ...(text.match(/([\d,]+\.\d{2})\s*[¥￥]/g) || [])
  ];
  if (allAmounts.length > 0) {
    const amounts = allAmounts
      .map(s => s.replace(/[¥￥\s,]/g, ''))
      .map(n => parseFloat(n))
      .filter(n => !isNaN(n) && n > 0);
    if (amounts.length > 0) {
      totalAmount = Math.max(...amounts).toFixed(2);
    }
  }

  // 项目名称 - 匹配 *类别*名称 格式
  let itemName = '';
  const itemMatch = text.match(/\*[^*]+\*([^\s]+)/);
  if (itemMatch) {
    itemName = itemMatch[0];  // 完整的 *类别*名称 格式
  }

  return { invoiceNo, totalAmount, itemName };
}

async function processInvoice(pdfPath) {
  return new Promise((resolve, reject) => {
    const pdfParser = new PDFParser();
    pdfParser.on('pdfParser_dataError', errData => reject(errData.parserError));
    pdfParser.on('pdfParser_dataReady', pdfData => {
      const text = extractText(pdfData);
      const result = parseInvoice(text);
      resolve(result);
    });
    pdfParser.loadPDF(pdfPath);
  });
}

async function getPdfFiles(dir) {
  const files = fs.readdirSync(dir);
  return files.filter(f => f.toLowerCase().endsWith('.pdf')).map(f => path.join(dir, f));
}

async function main() {
  const args = process.argv.slice(2);
  let targetPath = './2026-01';
  let files = [];

  if (args.length === 0) {
    files = await getPdfFiles(targetPath);
  } else if (args[0] === '--dir') {
    targetPath = args[1];
    files = await getPdfFiles(targetPath);
  } else if (args[0] === '--file') {
    files = args.slice(1);
  } else {
    console.log('用法:');
    console.log('  node index.js                    # 处理默认目录 2026-01');
    console.log('  node index.js --dir <目录>       # 处理指定目录');
    console.log('  node index.js --file <文件...>   # 处理指定文件');
    return;
  }

  if (files.length === 0) {
    console.log('未找到 PDF 文件');
    return;
  }

  console.log(`找到 ${files.length} 个 PDF 文件`);

  const results = [];
  for (const file of files) {
    try {
      const result = await processInvoice(file);
      result.fileName = path.basename(file);
      results.push(result);
    } catch (err) {
      console.error(`错误: ${path.basename(file)} - ${err.message}`);
    }
  }

  const csvWriter = createObjectCsvWriter({
    path: 'invoices.csv',
    header: [
      { id: 'fileName', title: '文件名' },
      { id: 'invoiceNo', title: '发票号码' },
      { id: 'totalAmount', title: '价税合计' },
      { id: 'itemName', title: '项目名称' }
    ]
  });

  await csvWriter.writeRecords(results);
  console.log(`\n已生成 invoices.csv，共 ${results.length} 条记录`);

  const incomplete = results.filter(r => !r.invoiceNo || !r.totalAmount || !r.itemName);
  if (incomplete.length > 0) {
    console.log(`\n警告: ${incomplete.length} 个文件解析不完整:`);
    incomplete.forEach(r => console.log(`  - ${r.fileName}`));
  }
}

main();
