package com.smartpc.modules.product.repository;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.List;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class ProductKeywordQueryTest {

    private static ProductKeywordQuery parse(String search) {
        return ProductKeywordQuery.parse(search, null);
    }

    @ParameterizedTest(name = "{0}")
    @DisplayName("TC-CHAT-29: Nhận ra danh mục, có dấu và không dấu")
    @CsvSource(delimiter = '|', value = {
            "vi xử lý amd              | CPU",
            "chip i5                   | CPU",
            "i5-12400F                 | CPU",
            "r5 7600                   | CPU",
            "card màn hình             | GPU",
            "card đồ họa               | GPU",
            "rtx4060                   | GPU",
            "4060ti                    | GPU",
            "chiến lol                 | GPU",
            "main b760 ddr4            | MOTHERBOARD",
            "bo mạch chủ               | MOTHERBOARD",
            "ram 16gb                  | RAM",
            "ddr5 6000                 | RAM",
            "ổ cứng                    | SSD_M2,SSD_SATA",
            "ssd nvme 1tb              | SSD_M2",
            "ssd sata                  | SSD_SATA",
            "nguồn 650w                | PSU",
            "vỏ case                   | CASE",
            "bể cá                     | CASE",
            "tản nhiệt cpu             | CPU_COOLER",
            "tản nước 360              | CPU_COOLER",
            "màn hình 2k               | MONITOR",
            "màn 24.5 inch             | MONITOR",
            "ban phim khong day        | KEYBOARD",
            "chuot logitech            | MOUSE",
            "main cho i5               | MOTHERBOARD",
            "nguồn cho card rtx 4060   | PSU",
            "tản cpu i5 13400f         | CPU_COOLER",
            "ssd cho main b760         | SSD_M2,SSD_SATA",
            "main b760 cho i5          | MOTHERBOARD",
            "mua cho card              | GPU",
            "tản nhiệt cho 7800x3d     | CPU_COOLER",
            "case lắp tản nước 360     | CASE",
            "main hỗ trợ ram ddr5      | MOTHERBOARD",
            "nguồn cooler master 650w  | PSU",
            "combo bàn phím cơ chuột   | KEYBOARD,MOUSE",
            "tấm lót                   | ''",
            "20 triệu build gì         | ''",
            "build pc esports          | ''",
    })
    void recognizesCategories(String search, String expected) {
        List<String> categories = expected.isEmpty() ? List.of() : List.of(expected.split(","));
        assertThat(parse(search).categories()).containsExactlyInAnyOrderElementsOf(categories);
    }

    @ParameterizedTest(name = "{0}")
    @DisplayName("TC-CHAT-29: Đọc mức giá, không nhầm mã sản phẩm thành giá")
    @CsvSource(delimiter = '|', nullValues = "-", value = {
            "card dưới 8 triệu           | -        | 8000000",
            "card duoi 8tr               | -        | 8000000",
            "card nhỏ hơn 8 triệu        | -        | 8000000",
            "card 8 triệu đổ lại         | -        | 8000000",
            "chuột dưới 500k             | -        | 500000",
            "card dưới 8.000.000đ        | -        | 8000000",
            "card trên 30 triệu          | 30000000 | -",
            "card từ 10 triệu trở lên    | 10000000 | -",
            "card từ 10 triệu            | 10000000 | -",
            "trên 5 triệu dưới 10 triệu  | 5000000  | 10000000",
            "card 5-10 triệu             | 5000000  | 10000000",
            "card từ 5 đến 10 triệu      | 5000000  | 10000000",
            "ram 500k - 1,5 triệu        | 500000   | 1500000",
            "card dưới 7tr5              | -        | 7500000",
            "card dưới 7 triệu rưỡi      | -        | 7500000",
            "chuột dưới 1tr250           | -        | 1250000",
            "chuột từ 500 đến 1 triệu    | 500000   | 1000000",
            "card tầm 10 triệu           | 5500000  | 14500000",
            "rtx 4060 - 8 triệu          | 4400000  | 11600000",
            "chuột 500k                  | 275000   | 725000",
            "chuột 500 nghìn             | 275000   | 725000",
            "chuột 500.000               | 275000   | 725000",
            "chuột 500000đ               | 275000   | 725000",
            "chuột 1500k                 | 825000   | 2175000",
            "bàn phím 1.200k             | 660000   | 1740000",
            "tản nhiệt nước 360 đen 3 triệu | 1650000 | 4350000",
            "build card rtx 4060 9 triệu | 4950000  | 13050000",
            "card 10 triệu               | 5500000  | 14500000",
            "i5-12400F                   | -        | -",
            "i9-14900K                   | -        | -",
            "ram ddr5-6000               | -        | -",
            "card hơn 4060               | -        | -",
            "ryzen 5 7600                | -        | -",
            "render 3d                   | -        | -",
            "màn hình từ 27 inch         | -        | -",
            "màn hình trên 27\"          | -        | -",
            "màn hình 24 đến 27 inch     | -        | -",
            "màn hình 4k                 | -        | -",
            "cpu trên 8 nhân             | -        | -",
            "card trên 100 fps           | -        | -",
            "main ít nhất 2 cổng lan     | -        | -",
            "build pc rtx 4060 25 triệu  | -        | -",
            "cpu i9 9900k                | -        | -",
            "cpu i5 13600k               | -        | -",
            "cpu ultra 7 265k            | -        | -",
            "case corsair 4000d          | -        | -",
            "rtx 4060 cũ                 | -        | -",
            "rtx 4060 cu                 | -        | -",
            "tầm 10 triệu                | -        | -",
            "build pc dưới 15 triệu      | -        | -",
    })
    void readsPrice(String search, Integer min, Integer max) {
        ProductKeywordQuery query = parse(search);
        assertThat(query.minPrice()).isEqualTo(min);
        assertThat(query.maxPrice()).isEqualTo(max);
    }

    @ParameterizedTest(name = "{0}")
    @DisplayName("TC-CHAT-29: Tách hãng, từ bắt buộc và từ tùy chọn")
    @CsvSource(delimiter = '|', value = {
            "i5-12400F                    | ''              | i512400f       | ''",
            "card asus tuf                | ASUS            | ''             | tuf",
            "chuột asus logitech          | ASUS,LOGITECH   | ''             | ''",
            "cpu amd                      | AMD             | ''             | ''",
            "card amd                     | ''              | radeon         | ''",
            "card nvidia                  | ''              | geforce        | ''",
            "main intel                   | ''              | ''             | intel",
            "ram g.skill 16 gb            | GSKILL          | 16gb           | ''",
            "case lian li                 | LIAN LI,LIANLI  | ''             | ''",
            "ryzen 5 7600                 | ''              | ryzen5,7600    | ''",
            "rtx 4070 ti super            | ''              | rtx,4070       | ti,super",
            "ssd samsung 990 pro 1tb      | SAMSUNG         | 990,1tb        | pro",
            "màn hình 2k                  | ''              | ''             | 2k",
            "bàn phím cơ đen              | ''              | ''             | đen",
            "ban phim co den              | ''              | ''             | den",
            "card dưới 8 triệu            | ''              | ''             | ''",
            "nguồn cho rtx 4060 ti        | ''              | ''             | ti",
            "tản nhiệt cho i5 13400f      | ''              | ''             | ''",
            "main cho ryzen 7 7800x3d     | ''              | ''             | ''",
            "case corsair 4000d           | CORSAIR         | 4000d          | ''",
            "chuột 500k                   | ''              | ''             | ''",
            "tản nhiệt nước 360 đen 3 triệu | ''            | 360            | nước,đen",
            "tản nhiệt nước 240 mm        | ''              | 240            | nước",
            "case lắp tản nước 360        | ''              | ''             | ''",
            "main cho 14600k              | ''              | ''             | ''",
            "main hỗ trợ ram ddr5         | ''              | ddr5           | ''",
            "màn hình cho 1440p           | ''              | ''             | 1440p",
            "nguồn cooler master 650w     | COOLER MASTER,COOLERMASTER | 650w | ''",
            "cpu 16 nhân 24 luồng         | ''              | 16cores,24threads | ''",
            "card trên 100 fps            | ''              | ''             | 100fps",
            "case 3 quạt                  | ''              | ''             | 3quạt",
            "màn hình từ 27 inch          | ''              | 27inch         | ''",
            "ram 16g                      | ''              | 16gb           | ''",
            "ram 16 g.skill               | GSKILL          | 16             | ''",
            "main socket 1700             | ''              | lga1700        | ''",
            "main lga 1700 ddr 5          | ''              | lga1700,ddr5   | ''",
            "chuột có dây                 | ''              | ''             | ''",
            "chuot co day                 | ''              | ''             | ''",
            "chuột không dây              | ''              | ''             | ''",
            "𝐫𝐭𝐱 𝟒𝟎𝟔𝟎                    | ''              | rtx,4060       | ''",
            "𠀀𠀁 asus    | ASUS            | ''             | ''",
    })
    void splitsTerms(String search, String brands, String required, String optional) {
        ProductKeywordQuery query = parse(search);
        assertThat(String.join(",", query.brands())).isEqualTo(brands);
        assertThat(String.join(",", query.requiredTerms())).isEqualTo(required);
        assertThat(String.join(",", query.optionalTerms())).isEqualTo(optional);
    }

    @ParameterizedTest(name = "{0}")
    @DisplayName("TC-CHAT-29: Nhận ra chuẩn kết nối có dây/không dây và coi là điều kiện cứng")
    @CsvSource(delimiter = '|', value = {
            "ban phim khong day            | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C | true  | false",
            "bàn phím không dây            | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C | true  | false",
            "chuột không dây               | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C | true  | false",
            "bàn phím wireless             | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C | true  | false",
            "wireless                      | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C | true  | false",
            "không dây                     | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C | true  | false",
            "bàn phím ko dây               | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C | true  | false",
            "bàn phím có dây               | Wired                                                       | true  | false",
            "chuột có dây                  | Wired                                                       | true  | false",
            "chuot co day                  | Wired                                                       | true  | false",
            "wired                         | Wired                                                       | true  | false",
            "bàn phím có dây và không dây  | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C,Wired | true | false",
            "bàn phím không dây corsair    | Wireless,Bluetooth / Wireless,Bluetooth / Wireless / Type-C | true  | false",
    })
    void recognizesConnectionTypes(String search, String expectedTypes, boolean hasCondition, boolean canRelax) {
        ProductKeywordQuery query = parse(search);
        assertThat(query.connectionTypes()).containsExactly(expectedTypes.split(","));
        assertThat(query.optionalTerms()).isEmpty();
        assertThat(query.hasCondition()).isEqualTo(hasCondition);
        assertThat(query.canRelax()).isEqualTo(canRelax);
    }

    @Test
    @DisplayName("TC-CHAT-29: Chỉ nới khi còn từ để bỏ; câu không hiểu gì thì không có điều kiện")
    void decidesWhenToRelax() {
        assertThat(parse("card chiến lol ngon").canRelax()).isTrue();
        assertThat(parse("rtx 5090").canRelax()).isFalse();
        assertThat(parse("superlight").canRelax()).isFalse();
        assertThat(parse("pc gaming esports").canRelax()).isTrue();

        for (String search : List.of("20 triệu build gì", "máy tính", "!!!")) {
            ProductKeywordQuery query = parse(search);
            assertThat(query.hasCondition()).as(search).isFalse();
            assertThat(query.optionalTerms()).as(search).isEmpty();
        }
    }

    @Test
    @DisplayName("TC-CHAT-29: Khách đã lọc danh mục thì chỉ thêm danh mục được nêu thẳng trong câu")
    void keepsCategoryFilterChosenByCustomer() {
        ProductKeywordQuery query = ProductKeywordQuery.parse("fury tầm 1 triệu", "RAM");
        assertThat(query.categories()).isEmpty();
        assertThat(query.maxPrice()).isEqualTo(1_450_000);

        // Danh mục nêu trong câu vẫn là điều kiện, nên lọc CPU mà tìm "chuột" thì không có sản phẩm nào
        assertThat(ProductKeywordQuery.parse("chuột", "CPU").categories()).containsExactly("MOUSE");
        assertThat(ProductKeywordQuery.parse("ddr5", "MOTHERBOARD").categories()).isEmpty();
        assertThat(ProductKeywordQuery.parse("fps", "MONITOR").categories()).isEmpty();
        assertThat(ProductKeywordQuery.parse("amd", "GPU").requiredTerms()).containsExactly("radeon");
        assertThat(ProductKeywordQuery.parse("amd", " ").brands()).containsExactly("AMD");
    }

    @ParameterizedTest(name = "{0} ~ {1}")
    @DisplayName("TC-CHAT-30: So một từ với tên sản phẩm thật")
    @CsvSource(delimiter = '|', value = {
            "i513400f | Bộ vi xử lý Intel Core i5-13400F (Up to 4.6GHz, 10 Cores 16 Threads, 20MB Cache) | true",
            "rtx4060  | Card màn hình MSI GeForce RTX 4060 Ventus 2X Black 8GB GDDR6                     | true",
            "ryzen5   | Bộ vi xử lý AMD Ryzen 5 7600 (3.8GHz~5.1GHz, 6 Cores 12 Threads)                 | true",
            "gskill   | RAM G.Skill Trident Z5 RGB 64GB (2x32GB) DDR5 6000MHz Silver                     | true",
            "b760     | Bo mạch chủ MSI PRO B760M-P DDR4 Micro-ATX                                       | true",
            "16gb     | Bộ nhớ RAM Kingston FURY Beast Black 16GB (2x8GB) DDR4 3200MHz                   | true",
            "16gb     | Card màn hình MSI GeForce RTX 4070 Ti SUPER 16G GAMING X SLIM                    | true",
            "16gb     | RAM Corsair Vengeance RGB 32GB (2x16GB) DDR5 6000MHz Black                       | false",
            "4gb      | Card màn hình ASUS ROG Strix GeForce RTX 4090 OC Edition 24GB                    | false",
            "80       | Màn hình Gaming ASUS TUF Gaming VG249Q3A 24 inch FHD Fast IPS 180Hz 1ms          | false",
            "16cores  | Bộ vi xử lý AMD Ryzen 7 7800X3D (4.2GHz~5.0GHz, 8 Cores 16 Threads, 104MB Cache) | false",
            "8cores   | Bộ vi xử lý AMD Ryzen 7 7800X3D (4.2GHz~5.0GHz, 8 Cores 16 Threads, 104MB Cache) | true",
            "ti       | Card màn hình MSI GeForce RTX 4070 Ti SUPER 16G GAMING X SLIM                    | true",
            "ti       | Card màn hình ASUS Dual GeForce RTX 4070 White OC Edition 12GB GDDR6X            | false",
            "rx       | Card màn hình GIGABYTE Radeon RX 7800 XT GAMING OC 16GB                          | true",
            "rx       | Card màn hình MSI GeForce RTX 4060 Ventus 2X Black 8GB GDDR6                     | false",
            "5090     | Card màn hình ASUS ROG Strix GeForce RTX 4090 OC Edition 24GB                    | false",
    })
    void matchesProductNames(String term, String productName, boolean expected) {
        Pattern pattern = Pattern.compile(ProductKeywordQuery.termPattern(term), Pattern.CASE_INSENSITIVE);
        assertThat(pattern.matcher(productName).find()).isEqualTo(expected);
    }
}
