import React from "react";
import { useNavigate } from "react-router-dom";
import { brandingData, categoriesData } from "../../../static/data";
import styles from "../../../styles/styles";
import { MdLaptopMac, MdFace, MdWatch, MdCheckroom, MdDirectionsRun, MdCardGiftcard, MdPets, MdPhoneIphone, MdHeadphones, MdCategory } from "react-icons/md";

const iconFor = (title = "") => {
  const t = title.toLowerCase();
  if (t.includes("computer") || t.includes("laptop")) return MdLaptopMac;
  if (t.includes("cosmetic") || t.includes("body")) return MdFace;
  if (t.includes("accessor")) return MdWatch;
  if (t.includes("cloth")) return MdCheckroom;
  if (t.includes("shoe")) return MdDirectionsRun;
  if (t.includes("gift")) return MdCardGiftcard;
  if (t.includes("pet")) return MdPets;
  if (t.includes("mobile") || t.includes("tablet")) return MdPhoneIphone;
  if (t.includes("music") || t.includes("gaming")) return MdHeadphones;
  return MdCategory;
};

const Categories = () => {
  const navigate = useNavigate();
  return (
    <>
      <div className={`${styles.section} hidden sm:block`}>
        <div
          className={`branding my-12 flex justify-between w-full shadow-sm bg-white p-5 rounded-md`}
        >
          {brandingData &&
            brandingData.map((i, index) => (
              <div className="flex items-start" key={index}>
                {i.icon}
                <div className="px-3">
                  <h3 className="font-bold text-sm md:text-base">{i.title}</h3>
                  <p className="text-xs md:text-sm">{i.Description}</p>
                </div>
              </div>
            ))}
        </div>
      </div>

      <div
        className={`${styles.section} bg-white p-6 rounded-lg mb-12`}
        id="categories"
      >
        <div className="grid grid-cols-1 gap-[5px] md:grid-cols-2 md:gap-[10px] lg:grid-cols-4 lg:gap-[20px] xl:grid-cols-5 xl:gap-[30px]">
          {categoriesData &&
            categoriesData.map((i) => {
              const handleSubmit = (i) => {
                navigate(`/products?category=${i.title}`);
              };
              return (
                <button
                  type="button"
                  className="w-full h-[100px] flex items-center gap-4 rounded-xl border border-gray-100 bg-white px-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#3321c8]/40 hover:shadow-md"
                  key={i.id}
                  onClick={() => handleSubmit(i)}
                >
                  {React.createElement(iconFor(i.title), { size: 34, className: "shrink-0 text-[#3321c8]" })}
                  <h5 className="text-[16px] leading-[1.3] font-[500]">{i.title}</h5>
                </button>
              );
            })}
        </div>
      </div>
    </>
  );
};

export default Categories;
